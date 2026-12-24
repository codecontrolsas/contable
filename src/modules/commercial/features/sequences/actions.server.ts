'use server';

import { revalidatePath } from 'next/cache';

import type { Prisma } from '@/generated/prisma/client';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { todayKey } from '@/shared/lib/followup';
import { startSequenceRun, stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { followupResult, requireCompanyId } from '@/modules/commercial/features/followup/helpers.server';
import { revalidateFollowup } from '@/modules/commercial/features/followup/revalidate.server';
import { assertOpportunityOwner } from '@/modules/commercial/shared/followup/opportunity-link.server';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { sequenceInputSchema, type SequenceInput } from './validators';

const CONFIG_PATH = '/dashboard/company/crm-sequences';
const DUPLICATE_AUTOSTART = 'Ya hay una secuencia automática para ese disparador';

/** Un disparador MANUAL no arranca solo: la marca "automática" no aplica. */
const normalize = (data: SequenceInput): SequenceInput => ({
  ...data,
  autoStart: data.trigger === 'MANUAL' ? false : data.autoStart,
});

/**
 * A lo sumo una secuencia activa con arranque automático por disparador.
 * El lock advisory serializa dos guardados simultáneos del mismo disparador hasta el commit.
 */
async function assertSingleAutoStart(
  tx: Prisma.TransactionClient,
  companyId: string,
  data: SequenceInput,
  ownId?: string
): Promise<void> {
  if (!data.autoStart || !data.isActive) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`crm-seq-autostart:${companyId}:${data.trigger}`}))`;
  const other = await tx.crmSequence.findFirst({
    where: {
      companyId,
      trigger: data.trigger,
      autoStart: true,
      isActive: true,
      deletedAt: null,
      ...(ownId && { id: { not: ownId } }),
    },
    select: { id: true },
  });
  if (other) throw new UserFacingError(DUPLICATE_AUTOSTART);
}

const stepsData = (steps: SequenceInput['steps']) =>
  steps.map((s, i) => ({ order: i + 1, action: s.action, description: s.description, offsetDays: s.offsetDays }));

export async function createSequence(input: SequenceInput): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const data = normalize(sequenceInputSchema.parse(input));
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const created = await prisma.$transaction(async (tx) => {
      await assertSingleAutoStart(tx, companyId, data);
      return tx.crmSequence.create({
        data: {
          companyId,
          name: data.name,
          trigger: data.trigger,
          autoStart: data.autoStart,
          isActive: data.isActive,
          createdBy,
          steps: { create: stepsData(data.steps) },
        },
        select: { id: true },
      });
    });
    revalidatePath(CONFIG_PATH);
    return created;
  }, 'Error al crear la secuencia', { input });
}

/**
 * Reemplaza los pasos. Los runs en curso siguen con los pasos nuevos por `order`;
 * si un run quedó con un paso que ya no existe, se completa al cumplir su compromiso actual.
 */
export async function updateSequence(id: string, input: SequenceInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const data = normalize(sequenceInputSchema.parse(input));
    const companyId = await requireCompanyId();
    await prisma.$transaction(async (tx) => {
      const existing = await tx.crmSequence.findFirst({
        where: { id, companyId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) throw new UserFacingError('Secuencia no encontrada');
      await assertSingleAutoStart(tx, companyId, data, id);
      await tx.crmSequence.update({
        where: { id },
        data: { name: data.name, trigger: data.trigger, autoStart: data.autoStart, isActive: data.isActive },
      });
      await tx.crmSequenceStep.deleteMany({ where: { sequenceId: id } });
      await tx.crmSequenceStep.createMany({ data: stepsData(data.steps).map((s) => ({ ...s, sequenceId: id })) });
    });
    revalidatePath(CONFIG_PATH);
  }, 'Error al actualizar la secuencia', { id, input });
}

/** Detiene los runs en curso y da de baja la secuencia (baja lógica: conserva el historial de runs). */
export async function deleteSequence(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    await prisma.$transaction(async (tx) => {
      const existing = await tx.crmSequence.findFirst({
        where: { id, companyId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) throw new UserFacingError('Secuencia no encontrada');
      await stopSequenceRuns(tx, { companyId, where: { sequenceId: id }, reason: 'SEQUENCE_DELETED', createdBy });
      await tx.crmSequence.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    });
    revalidatePath(CONFIG_PATH);
  }, 'Error al eliminar la secuencia', { id });
}

/** Arranca a mano una secuencia MANUAL o LEAD_CREATED sobre un lead/cliente (y, si se indica, una de sus oportunidades). */
export async function startSequence(
  target: FollowupTarget & { opportunityId?: string | null },
  sequenceId: string
): Promise<ActionResult<{ runId: string }>> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const opportunityId = target.opportunityId || null;
    const { ids, run } = await prisma.$transaction(async (tx) => {
      const sequence = await tx.crmSequence.findFirst({
        where: { id: sequenceId, companyId, isActive: true, deletedAt: null },
        select: { trigger: true },
      });
      if (!sequence) throw new UserFacingError('Secuencia no encontrada');
      if (sequence.trigger !== 'MANUAL' && sequence.trigger !== 'LEAD_CREATED') {
        throw new UserFacingError('Esta secuencia arranca sola');
      }
      const ids = await resolveTargetIds(tx, companyId, target);
      if (opportunityId) await assertOpportunityOwner(tx, { companyId, opportunityId, ...ids });
      const run = await startSequenceRun(tx, {
        companyId,
        sequenceId,
        target: { ...ids, opportunityId },
        createdBy,
        today: todayKey(),
      });
      if (!run) throw new UserFacingError('Esta secuencia ya está en curso');
      return { ids, run };
    });
    revalidateFollowup(ids);
    return run;
  }, 'Error al iniciar la secuencia', { target, sequenceId });
}

export async function stopSequence(runId: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const run = await prisma.crmSequenceRun.findFirst({
      where: { id: runId, companyId },
      select: { leadId: true, contractorId: true },
    });
    if (!run) throw new UserFacingError('Secuencia no encontrada');
    const stopped = await prisma.$transaction((tx) =>
      stopSequenceRuns(tx, { companyId, where: { runId }, reason: 'MANUAL', createdBy })
    );
    if (stopped === 0) throw new UserFacingError('La secuencia ya no está en curso');
    revalidateFollowup(run);
  }, 'Error al detener la secuencia', { runId });
}
