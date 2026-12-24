'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { dateFromKey, dateKey, todayKey } from '@/shared/lib/followup';
import { recordCrmEvent } from '@/shared/lib/followup/events.server';
import { ensureRenewalOpportunities } from '@/shared/lib/followup/renewals.server';
import { autoStartSequence, stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { lossReasonLabels } from '@/shared/utils/mappers';
import { followupResult, requireCompanyId } from '@/modules/commercial/features/followup/helpers.server';
import { revalidateFollowup } from '@/modules/commercial/features/followup/revalidate.server';
import { subscriptionInputSchema, subscriptionEndDateSchema, type SubscriptionInput } from './validators';

const REACTIVATE_ERROR = 'Para reactivar el abono indicá un vencimiento posterior';
const HAS_RENEWALS_ERROR = 'El abono tiene renovaciones: dalo de baja';
const DUPLICATE_RENEWAL_ERROR = 'Ya hubo una renovación para ese vencimiento';

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';

const findOwned = async (id: string, companyId: string) => {
  const subscription = await prisma.crmSubscription.findFirst({
    where: { id, companyId },
    select: { id: true, name: true, status: true, endDate: true, contractorId: true },
  });
  if (!subscription) throw new UserFacingError('Abono no encontrado');
  return subscription;
};

const toData = (data: SubscriptionInput) => ({
  name: data.name,
  amount: data.amount,
  currency: data.currency,
  startDate: dateFromKey(data.startDate),
  endDate: dateFromKey(data.endDate),
  notes: data.notes || null,
});

export async function createSubscription(contractorId: string, input: SubscriptionInput): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.subscriptions', 'create', { redirect: true });
  return followupResult(async () => {
    const data = subscriptionInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const client = await prisma.contractor.findFirst({ where: { id: contractorId, companyId }, select: { id: true } });
    if (!client) throw new UserFacingError('Cliente no encontrado');

    const created = await prisma.crmSubscription.create({
      data: { companyId, contractorId, ...toData(data), createdBy },
      select: { id: true },
    });
    await ensureRenewalOpportunities(companyId);
    revalidateFollowup({ leadId: null, contractorId });
    return created;
  }, 'Error al crear el abono', { contractorId, input });
}

/**
 * Edita los datos del abono; nunca cambia su estado (para reactivar: reactivateSubscription).
 * En un abono vigente, si cambia el vencimiento y hay una renovación abierta, se mueve esa misma oportunidad.
 * Un abono cerrado (NOT_RENEWED / CANCELLED) solo guarda los campos, sin lógica de renovación.
 */
export async function updateSubscription(id: string, input: SubscriptionInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.subscriptions', 'update', { redirect: true });
  return followupResult(async () => {
    const data = subscriptionInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const previousEnd = dateKey(existing.endDate);
    const isActive = existing.status === 'ACTIVE';

    try {
      await prisma.$transaction(async (tx) => {
        await tx.crmSubscription.updateMany({
          where: { id, companyId },
          data: toData(data),
        });
        if (isActive && data.endDate !== previousEnd) {
          await tx.crmOpportunity.updateMany({
            where: { companyId, subscriptionId: id, stage: { notIn: ['WON', 'LOST'] } },
            data: { renewalOfEndDate: dateFromKey(data.endDate), expectedCloseDate: dateFromKey(data.endDate) },
          });
        }
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new UserFacingError(DUPLICATE_RENEWAL_ERROR);
      throw error;
    }
    if (isActive) await ensureRenewalOpportunities(companyId);
    revalidateFollowup({ leadId: null, contractorId: existing.contractorId });
  }, 'Error al actualizar el abono', { id, input });
}

/** Reactiva un abono NOT_RENEWED / CANCELLED con un nuevo vencimiento (el período arranca en el vencimiento anterior). */
export async function reactivateSubscription(id: string, endDate: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.subscriptions', 'update', { redirect: true });
  return followupResult(async () => {
    const newEnd = subscriptionEndDateSchema.parse(endDate);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.status === 'ACTIVE') throw new UserFacingError('El abono ya está vigente');
    const previousEnd = dateKey(existing.endDate);
    if (newEnd <= previousEnd) throw new UserFacingError(REACTIVATE_ERROR);
    const createdBy = (await getCurrentUserId()) ?? '';
    try {
      await prisma.$transaction(async (tx) => {
        await tx.crmSubscription.updateMany({
          where: { id, companyId },
          data: { status: 'ACTIVE', startDate: existing.endDate, endDate: dateFromKey(newEnd) },
        });
        // Si quedó una renovación abierta de antes de la baja, se mueve en vez de crear una segunda
        await tx.crmOpportunity.updateMany({
          where: { companyId, subscriptionId: id, stage: { notIn: ['WON', 'LOST'] } },
          data: { renewalOfEndDate: dateFromKey(newEnd), expectedCloseDate: dateFromKey(newEnd) },
        });
        // La renovación que sigue abierta arranca su secuencia para el nuevo vencimiento
        // (si no queda ninguna, ensureRenewalOpportunities crea una nueva con su arranque automático)
        const open = await tx.crmOpportunity.findMany({
          where: { companyId, subscriptionId: id, stage: { notIn: ['WON', 'LOST'] } },
          select: { id: true },
        });
        for (const opportunity of open) {
          await autoStartSequence(tx, {
            companyId,
            trigger: 'RENEWAL',
            target: { contractorId: existing.contractorId, opportunityId: opportunity.id, subscriptionId: id },
            renewalEndKey: newEnd,
            today: todayKey(),
            createdBy,
          });
        }
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new UserFacingError(DUPLICATE_RENEWAL_ERROR);
      throw error;
    }
    await ensureRenewalOpportunities(companyId);
    revalidateFollowup({ leadId: null, contractorId: existing.contractorId });
  }, 'Error al reactivar el abono', { id, endDate });
}

/** Baja: queda CANCELLED (se conserva la historia), se detienen sus secuencias y su renovación abierta se cierra como perdida. */
export async function cancelSubscription(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.subscriptions', 'delete', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const createdBy = (await getCurrentUserId()) ?? '';
    await prisma.$transaction(async (tx) => {
      await tx.crmSubscription.updateMany({ where: { id, companyId }, data: { status: 'CANCELLED' } });
      await stopSequenceRuns(tx, { companyId, where: { subscriptionId: id }, reason: 'SUBSCRIPTION_CLOSED', createdBy });
      const open = await tx.crmOpportunity.findMany({
        where: { companyId, subscriptionId: id, stage: { notIn: ['WON', 'LOST'] } },
        select: { id: true, name: true },
      });
      const now = new Date();
      for (const opportunity of open) {
        await tx.crmOpportunity.updateMany({
          where: { id: opportunity.id, companyId, stage: { notIn: ['WON', 'LOST'] } },
          data: { stage: 'LOST', stageChangedAt: now, closedAt: now, lossReason: 'OTHER', lossNote: 'Abono dado de baja' },
        });
        await recordCrmEvent(tx, {
          companyId,
          contractorId: existing.contractorId,
          opportunityId: opportunity.id,
          event: 'OPPORTUNITY_LOST',
          summary: `Oportunidad perdida: ${opportunity.name} (${lossReasonLabels.OTHER})`,
          createdBy,
        });
      }
    });
    revalidateFollowup({ leadId: null, contractorId: existing.contractorId });
  }, 'Error al dar de baja el abono', { id });
}

/** Elimina el abono solo si nunca tuvo una oportunidad de renovación. */
export async function deleteSubscription(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.subscriptions', 'delete', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const renewals = await prisma.crmOpportunity.count({ where: { companyId, subscriptionId: id } });
    if (renewals > 0) throw new UserFacingError(HAS_RENEWALS_ERROR);
    await prisma.crmSubscription.deleteMany({ where: { id, companyId } });
    revalidateFollowup({ leadId: null, contractorId: existing.contractorId });
  }, 'Error al eliminar el abono', { id });
}
