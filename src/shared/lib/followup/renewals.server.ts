import 'server-only';

import moment from 'moment';
import type { CrmOpportunityStage } from '@/generated/prisma/enums';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';
import { RENEWAL_NOTICE_DAYS } from './constants';
import { addDaysKey, dateFromKey, dateKey, todayKey } from './dates';
import { recordCrmEvent, type FollowupDb } from './events.server';
import { pickDisplayAmount } from './opportunity-rules';
import { renewalOpportunityName, renewedPeriod } from './renewal-rules';
import { autoStartSequence, stopSequenceRuns } from './sequences.server';

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';

/**
 * Crea la oportunidad de renovación de cada abono ACTIVE que vence dentro de RENEWAL_NOTICE_DAYS
 * (o ya venció) y todavía no tiene una para ese vencimiento. Idempotente: el índice único
 * (subscriptionId, renewalOfEndDate) resuelve las carreras (la segunda se ignora).
 * Es un efecto del sistema: no exige permisos y nunca lanza (los errores se loguean).
 * Devuelve cuántas oportunidades creó.
 */
export async function ensureRenewalOpportunities(
  companyId: string,
  today: string = todayKey()
): Promise<number> {
  try {
    const candidates = await prisma.crmSubscription.findMany({
      where: {
        companyId,
        status: 'ACTIVE',
        endDate: { lte: dateFromKey(addDaysKey(today, RENEWAL_NOTICE_DAYS)) },
      },
      select: {
        id: true,
        name: true,
        amount: true,
        currency: true,
        endDate: true,
        contractorId: true,
        createdBy: true,
        opportunities: { select: { renewalOfEndDate: true } },
      },
    });

    let created = 0;
    for (const sub of candidates) {
      const endKey = dateKey(sub.endDate);
      if (sub.opportunities.some((o) => o.renewalOfEndDate && dateKey(o.renewalOfEndDate) === endKey)) {
        continue;
      }
      const name = renewalOpportunityName(sub.name, endKey);
      try {
        await prisma.$transaction(async (tx) => {
          const opportunity = await tx.crmOpportunity.create({
            data: {
              companyId,
              contractorId: sub.contractorId,
              name,
              stage: 'CONTACT',
              amount: sub.amount,
              currency: sub.currency,
              expectedCloseDate: sub.endDate,
              subscriptionId: sub.id,
              renewalOfEndDate: sub.endDate,
              createdBy: sub.createdBy,
            },
            select: { id: true },
          });
          await recordCrmEvent(tx, {
            companyId,
            contractorId: sub.contractorId,
            opportunityId: opportunity.id,
            event: 'OPPORTUNITY_CREATED',
            summary: `Oportunidad creada: ${name}`,
            createdBy: sub.createdBy,
          });
          await autoStartSequence(tx, {
            companyId,
            trigger: 'RENEWAL',
            target: {
              contractorId: sub.contractorId,
              opportunityId: opportunity.id,
              subscriptionId: sub.id,
            },
            createdBy: sub.createdBy,
            today,
            renewalEndKey: endKey,
          });
        });
        created += 1;
      } catch (error) {
        // Otra llamada ya la creó: nada que hacer
        if (!isUniqueViolation(error)) {
          logger.error('Error al crear la oportunidad de renovación', {
            data: { error, subscriptionId: sub.id },
          });
        }
      }
    }
    return created;
  } catch (error) {
    logger.error('Error al buscar abonos por renovar', { data: { error, companyId } });
    return 0;
  }
}

/**
 * Al cerrar una oportunidad de renovación actualiza el abono: ganada lo extiende un período,
 * perdida lo deja NO renovado. Ambas detienen las secuencias del abono. Sin abono, no hace nada.
 * Debe llamarse dentro de la transacción del cambio de etapa.
 */
export async function closeRenewal(
  db: FollowupDb,
  input: {
    companyId: string;
    opportunityId: string;
    stage: Extract<CrmOpportunityStage, 'WON' | 'LOST'>;
    createdBy: string;
    today: string;
  }
): Promise<void> {
  const { companyId, opportunityId, stage, createdBy, today } = input;
  const opportunity = await db.crmOpportunity.findFirst({
    where: { id: opportunityId, companyId },
    select: {
      amount: true,
      currency: true,
      renewalOfEndDate: true,
      quotes: { select: { status: true, issueDate: true, total: true, currency: true } },
      subscription: {
        select: { id: true, name: true, status: true, endDate: true, contractorId: true, amount: true, currency: true },
      },
    },
  });
  const sub = opportunity?.subscription;
  if (!opportunity || !sub) return;
  // Solo la oportunidad que renueva el período vigente de un abono vigente: reabrir y ganar otra vez,
  // o cerrar una renovación vieja, no vuelven a tocar el abono.
  if (
    sub.status !== 'ACTIVE' ||
    !opportunity.renewalOfEndDate ||
    dateKey(opportunity.renewalOfEndDate) !== dateKey(sub.endDate)
  ) {
    return;
  }

  if (stage === 'WON') {
    const period = renewedPeriod(dateKey(sub.endDate), today);
    // El monto de la renovación es el negociado (presupuesto vigente o monto manual); sin monto, el del abono
    const price = pickDisplayAmount(
      opportunity.quotes.map((q) => ({ ...q, total: Number(q.total) })),
      { amount: opportunity.amount === null ? null : Number(opportunity.amount), currency: opportunity.currency }
    );
    await db.crmSubscription.updateMany({
      where: { id: sub.id, companyId },
      data: {
        startDate: dateFromKey(period.startKey),
        endDate: dateFromKey(period.endKey),
        status: 'ACTIVE',
        ...(price && { amount: price.amount, currency: price.currency }),
      },
    });
    await recordCrmEvent(db, {
      companyId,
      contractorId: sub.contractorId,
      opportunityId,
      event: 'SUBSCRIPTION_RENEWED',
      summary: `Abono renovado: ${sub.name} hasta ${moment.utc(period.endKey, 'YYYY-MM-DD').format('DD/MM/YYYY')}`,
      createdBy,
    });
  } else {
    await db.crmSubscription.updateMany({
      where: { id: sub.id, companyId },
      data: { status: 'NOT_RENEWED' },
    });
    await recordCrmEvent(db, {
      companyId,
      contractorId: sub.contractorId,
      opportunityId,
      event: 'SUBSCRIPTION_NOT_RENEWED',
      summary: `Abono no renovado: ${sub.name}`,
      createdBy,
    });
  }
  await stopSequenceRuns(db, {
    companyId,
    where: { subscriptionId: sub.id },
    reason: 'SUBSCRIPTION_CLOSED',
    createdBy,
  });
}
