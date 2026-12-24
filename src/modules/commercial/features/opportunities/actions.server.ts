'use server';

import type { Prisma } from '@/generated/prisma/client';
import type { QuoteStatus } from '@/generated/prisma/enums';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { dateFromKey, todayKey } from '@/shared/lib/followup';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { lossReasonLabels, opportunityStageLabels } from '@/shared/utils/mappers';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { closeRenewal } from '@/shared/lib/followup/renewals.server';
import { advanceOnQuoteSent } from '@/modules/commercial/shared/followup/opportunity-link.server';
import { followupResult, requireCompanyId } from '@/modules/commercial/features/followup/helpers.server';
import { revalidateFollowup } from '@/modules/commercial/features/followup/revalidate.server';
import {
  opportunityInputSchema,
  stageChangeSchema,
  type OpportunityInput,
  type StageChangeInput,
} from './validators';

const QUOTE_SENT_STATUSES: QuoteStatus[] = ['SENT', 'ACCEPTED', 'COMPLETED'];

const findOwned = async (id: string, companyId: string) => {
  const opportunity = await prisma.crmOpportunity.findFirst({
    where: { id, companyId },
    select: {
      id: true,
      name: true,
      stage: true,
      leadId: true,
      contractorId: true,
      subscriptionId: true,
      lead: { select: { status: true, convertedToClientId: true } },
    },
  });
  if (!opportunity) throw new UserFacingError('Oportunidad no encontrada');
  return opportunity;
};

const toData = (data: OpportunityInput) => ({
  name: data.name,
  amount: data.amount ?? null,
  currency: data.currency,
  expectedCloseDate: data.expectedCloseDate ? dateFromKey(data.expectedCloseDate) : null,
});

export async function createOpportunity(target: FollowupTarget, input: OpportunityInput): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.opportunities', 'create', { redirect: true });
  return followupResult(async () => {
    const data = opportunityInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const ids = await resolveTargetIds(prisma, companyId, target);

    const created = await prisma.$transaction(async (tx) => {
      const opportunity = await tx.crmOpportunity.create({
        data: { companyId, ...ids, ...toData(data), createdBy },
        select: { id: true },
      });
      await recordCrmEvent(tx, {
        companyId,
        ...ids,
        opportunityId: opportunity.id,
        event: 'OPPORTUNITY_CREATED',
        summary: `Oportunidad creada: ${data.name}`,
        createdBy,
      });
      return opportunity;
    });
    revalidateFollowup(ids);
    return created;
  }, 'Error al crear la oportunidad', { target });
}

export async function updateOpportunity(id: string, input: OpportunityInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.opportunities', 'update', { redirect: true });
  return followupResult(async () => {
    const data = opportunityInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    await prisma.crmOpportunity.updateMany({ where: { id, companyId }, data: toData(data) });
    revalidateFollowup(existing);
  }, 'Error al actualizar la oportunidad', { id });
}

/**
 * Elimina la oportunidad; lo vinculado (presupuestos, actividades, etc.) queda sin oportunidad.
 * Antes detiene sus secuencias en curso. La renovación de un abono no se elimina (se recrearía sola).
 */
export async function deleteOpportunity(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.opportunities', 'delete', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.subscriptionId) {
      throw new UserFacingError('Es la renovación de un abono: marcala como perdida o da de baja el abono');
    }
    const createdBy = (await getCurrentUserId()) ?? '';
    await prisma.$transaction(async (tx) => {
      await stopSequenceRuns(tx, { companyId, where: { opportunityId: id }, reason: 'OPPORTUNITY_CLOSED', createdBy });
      await tx.crmOpportunity.deleteMany({ where: { id, companyId } });
    });
    revalidateFollowup(existing);
  }, 'Error al eliminar la oportunidad', { id });
}

const stageEvent = (input: StageChangeInput, name: string, from: StageChangeInput['fromStage']) => {
  if (input.stage === 'WON') return { event: 'OPPORTUNITY_WON', summary: `Oportunidad ganada: ${name}` } as const;
  if (input.stage === 'LOST') {
    const reason = lossReasonLabels[input.lossReason!];
    return { event: 'OPPORTUNITY_LOST', summary: `Oportunidad perdida: ${name} (${reason})` } as const;
  }
  return {
    event: 'OPPORTUNITY_STAGE_CHANGED',
    summary: `${name}: ${opportunityStageLabels[from]} → ${opportunityStageLabels[input.stage]}`,
  } as const;
};

const stageData = (input: StageChangeInput): Prisma.CrmOpportunityUpdateManyMutationInput => {
  const now = new Date();
  if (input.stage === 'LOST') {
    return { stage: 'LOST', stageChangedAt: now, closedAt: now, lossReason: input.lossReason, lossNote: input.lossNote ?? null };
  }
  if (input.stage === 'WON') return { stage: 'WON', stageChangedAt: now, closedAt: now, lossReason: null, lossNote: null };
  return { stage: input.stage, stageChangedAt: now, closedAt: null, lossReason: null, lossNote: null };
};

/** Cambia la etapa solo si sigue en `fromStage` (otra pantalla pudo haberla movido). */
export async function changeOpportunityStage(
  id: string,
  input: StageChangeInput
): Promise<ActionResult<{ offerConversion: boolean }>> {
  await checkPermission('commercial.opportunities', 'update', { redirect: true });
  return followupResult(async () => {
    const data = stageChangeSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const createdBy = (await getCurrentUserId()) ?? '';
    const { event, summary } = stageEvent(data, existing.name, data.fromStage);

    await prisma.$transaction(async (tx) => {
      const { count } = await tx.crmOpportunity.updateMany({
        where: { id, companyId, stage: data.fromStage },
        data: stageData(data),
      });
      if (count === 0) throw new UserFacingError('La oportunidad cambió de etapa; actualizá la página');
      await recordCrmEvent(tx, {
        companyId,
        leadId: existing.leadId,
        contractorId: existing.contractorId,
        opportunityId: id,
        event,
        summary,
        createdBy,
      });
      if (data.stage === 'WON' || data.stage === 'LOST') {
        await stopSequenceRuns(tx, { companyId, where: { opportunityId: id }, reason: 'OPPORTUNITY_CLOSED', createdBy });
        await closeRenewal(tx, { companyId, opportunityId: id, stage: data.stage, createdBy, today: todayKey() });
      }
    });
    revalidateFollowup(existing);

    const lead = existing.lead;
    const offerConversion =
      data.stage === 'WON' &&
      !!lead &&
      !lead.convertedToClientId &&
      lead.status !== 'CONVERTED' &&
      !existing.contractorId;
    return { offerConversion };
  }, 'Error al cambiar la etapa', { id, input });
}

export async function linkQuoteToOpportunity(opportunityId: string, quoteId: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.opportunities', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const opportunity = await findOwned(opportunityId, companyId);
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, companyId },
      select: { id: true, status: true, leadId: true, contractorId: true },
    });
    const sameLead = !!quote?.leadId && quote.leadId === opportunity.leadId;
    const sameClient = !!quote?.contractorId && quote.contractorId === opportunity.contractorId;
    if (!quote || (!sameLead && !sameClient)) throw new UserFacingError('El presupuesto no es de esta empresa');
    const createdBy = (await getCurrentUserId()) ?? '';

    await prisma.$transaction(async (tx) => {
      await tx.quote.updateMany({ where: { id: quoteId, companyId }, data: { opportunityId } });
      // La secuencia y los compromisos que el presupuesto ya tenía en curso pasan a la oportunidad
      await tx.crmSequenceRun.updateMany({
        where: { companyId, quoteId, status: 'ACTIVE' },
        data: { opportunityId },
      });
      await tx.crmCommitment.updateMany({
        where: { companyId, sequenceRun: { quoteId }, status: 'PENDING' },
        data: { opportunityId },
      });
      if (QUOTE_SENT_STATUSES.includes(quote.status)) {
        await advanceOnQuoteSent(tx, { companyId, opportunityId, createdBy });
      }
    });
    revalidateFollowup(opportunity);
  }, 'Error al vincular el presupuesto', { opportunityId, quoteId });
}

export async function unlinkQuoteFromOpportunity(quoteId: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.opportunities', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, companyId },
      select: { leadId: true, contractorId: true },
    });
    if (!quote) throw new UserFacingError('Presupuesto no encontrado');
    await prisma.quote.updateMany({ where: { id: quoteId, companyId }, data: { opportunityId: null } });
    revalidateFollowup(quote);
  }, 'Error al desvincular el presupuesto', { quoteId });
}
