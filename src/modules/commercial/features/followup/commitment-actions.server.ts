'use server';

import type { Prisma } from '@/generated/prisma/client';
import type { CrmSequenceAction } from '@/generated/prisma/enums';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { dateFromKey, todayKey } from '@/shared/lib/followup';
import { advanceSequenceOnCommitmentDone, stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { commitmentInputSchema, type CommitmentInput } from './validators';
import { assertCompanyRefs, followupResult, requireCompanyId } from './helpers.server';
import { revalidateFollowup } from './revalidate.server';

type NextStep = { dueDate: string; action: CrmSequenceAction };

const findOwned = async (id: string, companyId: string) => {
  const commitment = await prisma.crmCommitment.findFirst({
    where: { id, companyId },
    select: {
      id: true,
      description: true,
      status: true,
      leadId: true,
      contractorId: true,
      opportunityId: true,
      sequenceRunId: true,
      sequenceStep: true,
      sequenceRun: { select: { status: true, currentStep: true } },
    },
  });
  if (!commitment) throw new UserFacingError('Compromiso no encontrado');
  return commitment;
};

/** Cambia un compromiso solo si sigue PENDING (puede haberse cumplido o cancelado desde otra pantalla). */
const updatePending = async (
  id: string,
  companyId: string,
  data: Prisma.CrmCommitmentUpdateManyMutationInput,
  db: Prisma.TransactionClient = prisma
) => {
  const { count } = await db.crmCommitment.updateMany({ where: { id, companyId, status: 'PENDING' }, data });
  if (count === 0) throw new UserFacingError('El compromiso ya no está pendiente');
};

export async function createCommitment(target: FollowupTarget, input: CommitmentInput): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  return followupResult(async () => {
    const data = commitmentInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const ids = await resolveTargetIds(prisma, companyId, target);
    const opportunityId = data.opportunityId || null;
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId, opportunityId, owner: ids });

    const created = await prisma.crmCommitment.create({
      data: {
        companyId,
        ...ids,
        description: data.description,
        party: data.party,
        dueDate: dateFromKey(data.dueDate),
        contactId: data.contactId ?? null,
        opportunityId,
        createdBy,
      },
      select: { id: true },
    });
    revalidateFollowup(ids);
    return created;
  }, 'Error al crear el compromiso', { target });
}

export async function updateCommitment(id: string, input: CommitmentInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const data = commitmentInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    // undefined = conservar la oportunidad actual; ''/null = desvincular; uuid = validar y vincular
    const opportunityId = data.opportunityId === undefined ? undefined : data.opportunityId || null;
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId, opportunityId, owner: existing });

    await prisma.crmCommitment.update({
      where: { id },
      data: {
        description: data.description,
        party: data.party,
        dueDate: dateFromKey(data.dueDate),
        contactId: data.contactId ?? null,
        ...(opportunityId !== undefined && { opportunityId }),
      },
    });
    revalidateFollowup(existing);
  }, 'Error al actualizar el compromiso', { id });
}

export async function postponeCommitment(id: string, dueDate: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const data = commitmentInputSchema.shape.dueDate.parse(dueDate);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    await updatePending(id, companyId, { dueDate: dateFromKey(data) });
    revalidateFollowup(existing);
  }, 'Error al posponer el compromiso', { id, dueDate });
}

export async function cancelCommitment(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const createdBy = (await getCurrentUserId()) ?? '';
    await prisma.$transaction(async (tx) => {
      await updatePending(id, companyId, { status: 'CANCELLED' }, tx);
      // Cancelar el paso actual de una secuencia en curso la detiene
      const run = existing.sequenceRun;
      if (existing.sequenceRunId && run?.status === 'ACTIVE' && run.currentStep === existing.sequenceStep) {
        await stopSequenceRuns(tx, { companyId, where: { runId: existing.sequenceRunId }, reason: 'MANUAL', createdBy });
      }
    });
    revalidateFollowup(existing);
  }, 'Error al cancelar el compromiso', { id });
}

/** Completa un compromiso y deja el evento en el historial. Si ya estaba cumplido no hace nada. */
export async function completeCommitment(id: string): Promise<ActionResult<{ nextStep: NextStep | null }>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.status === 'DONE') return { nextStep: null };
    if (existing.status === 'CANCELLED') throw new UserFacingError('El compromiso fue cancelado');
    const createdBy = (await getCurrentUserId()) ?? '';

    const nextStep = await prisma.$transaction(async (tx): Promise<NextStep | null> => {
      // Solo el que pasa de PENDING a DONE registra el evento (evita duplicados por doble clic)
      const { count } = await tx.crmCommitment.updateMany({
        where: { id, companyId, status: 'PENDING' },
        data: { status: 'DONE', completedAt: new Date() },
      });
      if (count === 0) return null;
      await recordCrmEvent(tx, {
        companyId,
        leadId: existing.leadId,
        contractorId: existing.contractorId,
        opportunityId: existing.opportunityId,
        event: 'COMMITMENT_DONE',
        summary: `Cumplido: ${existing.description}`,
        createdBy,
      });
      // Si era el paso de una secuencia, avanza al siguiente en la misma transacción
      const today = todayKey();
      const next = await advanceSequenceOnCommitmentDone(tx, { companyId, commitmentId: id, completedKey: today, createdBy, today });
      return next ? { dueDate: next.nextDueKey, action: next.action } : null;
    });
    revalidateFollowup(existing);
    return { nextStep };
  }, 'Error al completar el compromiso', { id });
}
