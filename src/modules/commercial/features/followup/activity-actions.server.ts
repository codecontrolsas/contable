'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import { dateFromKey } from '@/shared/lib/followup';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import { activityInputSchema, type ActivityInput } from './validators';
import { assertCompanyRefs, requireCompanyId, rethrowFollowupError } from './helpers.server';
import { revalidateFollowup } from './revalidate.server';

const SYSTEM_LOCKED = 'Los eventos automáticos no se pueden modificar';

/** Crea una actividad y, si viene `commitment`, su compromiso vinculado, en una transacción. */
export async function createActivity(target: FollowupTarget, input: ActivityInput): Promise<{ id: string }> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  try {
    const data = activityInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const ids = await resolveTargetIds(prisma, companyId, target);
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId ?? data.commitment?.contactId });

    const activity = await prisma.$transaction(async (tx) => {
      const created = await tx.crmActivity.create({
        data: {
          companyId,
          ...ids,
          type: data.type,
          occurredAt: new Date(data.occurredAt),
          summary: data.summary,
          agreements: data.agreements || null,
          contactId: data.contactId ?? null,
          createdBy,
        },
        select: { id: true },
      });
      if (data.commitment) {
        await tx.crmCommitment.create({
          data: {
            companyId,
            ...ids,
            description: data.commitment.description,
            party: data.commitment.party,
            dueDate: dateFromKey(data.commitment.dueDate),
            contactId: data.commitment.contactId ?? data.contactId ?? null,
            activityId: created.id,
            createdBy,
          },
        });
      }
      return created;
    });

    revalidateFollowup(ids);
    return { id: activity.id };
  } catch (error) {
    rethrowFollowupError(error, 'Error al registrar la actividad', { target });
  }
}

/** Edita una actividad manual. El compromiso asociado no se modifica desde acá. */
export async function updateActivity(id: string, input: ActivityInput): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const data = activityInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await prisma.crmActivity.findFirst({
      where: { id, companyId },
      select: { id: true, type: true, leadId: true, contractorId: true },
    });
    if (!existing) throw new UserFacingError('Actividad no encontrada');
    if (existing.type === 'SYSTEM') throw new UserFacingError(SYSTEM_LOCKED);
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId });

    await prisma.crmActivity.update({
      where: { id },
      data: {
        type: data.type,
        occurredAt: new Date(data.occurredAt),
        summary: data.summary,
        agreements: data.agreements || null,
        contactId: data.contactId ?? null,
      },
    });
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al actualizar la actividad', { id });
  }
}

export async function deleteActivity(id: string): Promise<void> {
  await checkPermission('commercial.followup', 'delete', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const existing = await prisma.crmActivity.findFirst({
      where: { id, companyId },
      select: { id: true, type: true, leadId: true, contractorId: true },
    });
    if (!existing) throw new UserFacingError('Actividad no encontrada');
    if (existing.type === 'SYSTEM') throw new UserFacingError(SYSTEM_LOCKED);

    await prisma.crmActivity.delete({ where: { id } });
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al eliminar la actividad', { id });
  }
}
