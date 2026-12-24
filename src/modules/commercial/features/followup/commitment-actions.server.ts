'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import { dateFromKey } from '@/shared/lib/followup';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { commitmentInputSchema, type CommitmentInput } from './validators';
import { assertCompanyRefs, requireCompanyId, rethrowFollowupError } from './helpers.server';
import { revalidateFollowup } from './revalidate.server';

const findOwned = async (id: string, companyId: string) => {
  const commitment = await prisma.crmCommitment.findFirst({
    where: { id, companyId },
    select: { id: true, description: true, status: true, leadId: true, contractorId: true },
  });
  if (!commitment) throw new UserFacingError('Compromiso no encontrado');
  return commitment;
};

export async function createCommitment(target: FollowupTarget, input: CommitmentInput): Promise<{ id: string }> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  try {
    const data = commitmentInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const ids = await resolveTargetIds(prisma, companyId, target);
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId });

    const created = await prisma.crmCommitment.create({
      data: {
        companyId,
        ...ids,
        description: data.description,
        party: data.party,
        dueDate: dateFromKey(data.dueDate),
        contactId: data.contactId ?? null,
        createdBy,
      },
      select: { id: true },
    });
    revalidateFollowup(ids);
    return created;
  } catch (error) {
    rethrowFollowupError(error, 'Error al crear el compromiso', { target });
  }
}

export async function updateCommitment(id: string, input: CommitmentInput): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const data = commitmentInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId });

    await prisma.crmCommitment.update({
      where: { id },
      data: {
        description: data.description,
        party: data.party,
        dueDate: dateFromKey(data.dueDate),
        contactId: data.contactId ?? null,
      },
    });
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al actualizar el compromiso', { id });
  }
}

export async function postponeCommitment(id: string, dueDate: string): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const data = commitmentInputSchema.shape.dueDate.parse(dueDate);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    await prisma.crmCommitment.update({ where: { id }, data: { dueDate: dateFromKey(data) } });
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al posponer el compromiso', { id, dueDate });
  }
}

export async function cancelCommitment(id: string): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    await prisma.crmCommitment.update({ where: { id }, data: { status: 'CANCELLED' } });
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al cancelar el compromiso', { id });
  }
}

/** Completa un compromiso y deja el evento en el historial. Si ya estaba cumplido no hace nada. */
export async function completeCommitment(id: string): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.status === 'DONE') return;
    if (existing.status === 'CANCELLED') throw new UserFacingError('El compromiso fue cancelado');
    const createdBy = (await getCurrentUserId()) ?? '';

    await prisma.$transaction(async (tx) => {
      // Solo el que pasa de PENDING a DONE registra el evento (evita duplicados por doble clic)
      const { count } = await tx.crmCommitment.updateMany({
        where: { id, companyId, status: 'PENDING' },
        data: { status: 'DONE', completedAt: new Date() },
      });
      if (count === 0) return;
      await recordCrmEvent(tx, {
        companyId,
        leadId: existing.leadId,
        contractorId: existing.contractorId,
        event: 'COMMITMENT_DONE',
        summary: `Cumplido: ${existing.description}`,
        createdBy,
      });
    });
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al completar el compromiso', { id });
  }
}
