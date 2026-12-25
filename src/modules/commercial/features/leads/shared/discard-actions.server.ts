'use server';

import { followupResult, requireCompanyId } from '@/modules/commercial/features/followup/helpers.server';
import { revalidateFollowup } from '@/modules/commercial/features/followup/revalidate.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { leadStatusLabels, lossReasonLabels } from '@/shared/utils/mappers';
import { discardLeadSchema, type DiscardLeadInput } from './discard-schema';

const STALE_MESSAGE = 'El lead cambió de estado; actualizá la página';

async function findLead(id: string, companyId: string) {
  const lead = await prisma.lead.findFirst({
    where: { id, companyId, isActive: true },
    select: { status: true, discardedFrom: true },
  });
  if (!lead) throw new UserFacingError('Lead no encontrado');
  return lead;
}

/** Descarta un lead con motivo obligatorio: sale del seguimiento y se detienen sus secuencias. */
export async function discardLead(id: string, input: DiscardLeadInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.leads', 'update', { redirect: true });
  return followupResult(async () => {
    const parsed = discardLeadSchema.safeParse(input);
    if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);
    const { reason, note } = parsed.data;
    const companyId = await requireCompanyId();
    const { status } = await findLead(id, companyId);
    if (status === 'REJECTED') throw new UserFacingError('El lead ya está descartado');
    if (status === 'CONVERTED') throw new UserFacingError('Un lead convertido en cliente no se puede descartar');
    const createdBy = (await getCurrentUserId()) ?? '';

    await prisma.$transaction(async (tx) => {
      const { count } = await tx.lead.updateMany({
        where: { id, companyId, isActive: true, status },
        data: {
          status: 'REJECTED',
          discardReason: reason,
          discardNote: note || null,
          discardedAt: new Date(),
          discardedFrom: status,
        },
      });
      if (count === 0) throw new UserFacingError(STALE_MESSAGE);
      await recordCrmEvent(tx, {
        companyId,
        leadId: id,
        event: 'LEAD_STATUS_CHANGED',
        summary: `Lead descartado: ${lossReasonLabels[reason]}${note ? ` — ${note}` : ''}`,
        createdBy,
      });
      await stopSequenceRuns(tx, { companyId, where: { leadId: id }, reason: 'LEAD_REJECTED', createdBy });
    });
    revalidateFollowup({ leadId: id, contractorId: null });
  }, 'Error al descartar el lead', { id });
}

/**
 * Recupera un lead descartado para volver a trabajarlo. Vuelve a Nuevo si estaba así al descartarlo;
 * en cualquier otro caso, a Contactado. El motivo queda en el historial. Las secuencias no se reanudan.
 */
export async function recoverLead(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.leads', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const lead = await findLead(id, companyId);
    if (lead.status !== 'REJECTED') throw new UserFacingError('El lead no está descartado');
    const status = lead.discardedFrom === 'NEW' ? 'NEW' : 'CONTACTED';
    const createdBy = (await getCurrentUserId()) ?? '';

    await prisma.$transaction(async (tx) => {
      const { count } = await tx.lead.updateMany({
        where: { id, companyId, isActive: true, status: 'REJECTED' },
        data: { status, discardReason: null, discardNote: null, discardedAt: null, discardedFrom: null },
      });
      if (count === 0) throw new UserFacingError(STALE_MESSAGE);
      await recordCrmEvent(tx, {
        companyId,
        leadId: id,
        event: 'LEAD_STATUS_CHANGED',
        summary: `Lead recuperado: vuelve a ${leadStatusLabels[status]}`,
        createdBy,
      });
    });
    revalidateFollowup({ leadId: id, contractorId: null });
  }, 'Error al recuperar el lead', { id });
}
