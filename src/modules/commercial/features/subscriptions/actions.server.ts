'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { dateFromKey, dateKey } from '@/shared/lib/followup';
import { ensureRenewalOpportunities } from '@/shared/lib/followup/renewals.server';
import { stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { followupResult, requireCompanyId } from '@/modules/commercial/features/followup/helpers.server';
import { revalidateFollowup } from '@/modules/commercial/features/followup/revalidate.server';
import { subscriptionInputSchema, type SubscriptionInput } from './validators';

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
 * Edita el abono. Un abono NOT_RENEWED o CANCELLED se reactiva (queda ACTIVE) y exige un vencimiento
 * posterior al que tenía. Si cambia el vencimiento y hay una renovación abierta, se mueve esa misma oportunidad.
 */
export async function updateSubscription(id: string, input: SubscriptionInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.subscriptions', 'update', { redirect: true });
  return followupResult(async () => {
    const data = subscriptionInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const previousEnd = dateKey(existing.endDate);
    const reactivating = existing.status !== 'ACTIVE';
    if (reactivating && data.endDate <= previousEnd) throw new UserFacingError(REACTIVATE_ERROR);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.crmSubscription.updateMany({
          where: { id, companyId },
          data: { ...toData(data), status: 'ACTIVE' },
        });
        if (data.endDate !== previousEnd) {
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
    await ensureRenewalOpportunities(companyId);
    revalidateFollowup({ leadId: null, contractorId: existing.contractorId });
  }, 'Error al actualizar el abono', { id, input });
}

/** Baja: queda CANCELLED (se conserva la historia) y se detienen sus secuencias. */
export async function cancelSubscription(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.subscriptions', 'delete', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const createdBy = (await getCurrentUserId()) ?? '';
    await prisma.$transaction(async (tx) => {
      await tx.crmSubscription.updateMany({ where: { id, companyId }, data: { status: 'CANCELLED' } });
      await stopSequenceRuns(tx, { companyId, where: { subscriptionId: id }, reason: 'SUBSCRIPTION_CLOSED', createdBy });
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
