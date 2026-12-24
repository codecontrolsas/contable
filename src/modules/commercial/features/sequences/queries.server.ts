'use server';

import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { targetWhere } from '@/modules/commercial/shared/followup/target.server';
import { requireCompanyId, rethrowFollowupError } from '@/modules/commercial/features/followup/helpers.server';
import { ensureDefaultSequences } from '@/shared/lib/followup/sequences.server';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import type { ActiveRun, SequenceListItem, StartableSequence } from './types';

/** Secuencias de la empresa para la pantalla de configuración. Si no tiene ninguna, crea las de entrada. */
export async function getSequences(): Promise<SequenceListItem[]> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    // El lock advisory de ensureDefaultSequences solo protege dentro de una transacción
    const rows = await prisma.$transaction(async (tx) => {
      await ensureDefaultSequences(tx, companyId);
      return tx.crmSequence.findMany({
        where: { companyId, deletedAt: null },
        orderBy: [{ trigger: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          trigger: true,
          autoStart: true,
          isActive: true,
          steps: { orderBy: { order: 'asc' }, select: { action: true, description: true, offsetDays: true } },
          _count: { select: { runs: { where: { status: 'ACTIVE' } } } },
        },
      });
    });
    return rows.map(({ _count, ...row }) => ({ ...row, activeRuns: _count.runs }));
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener las secuencias', {});
  }
}

/** Secuencias activas que se pueden arrancar a mano (disparador manual o de lead nuevo). */
export async function getStartableSequences(): Promise<StartableSequence[]> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    return await prisma.crmSequence.findMany({
      where: { companyId, isActive: true, deletedAt: null, trigger: { in: ['MANUAL', 'LEAD_CREATED'] } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener las secuencias', {});
  }
}

/** Secuencias en curso de un lead/cliente; con `opportunityId`, solo las de esa oportunidad. */
export async function getActiveRuns(target: FollowupTarget & { opportunityId?: string | null }): Promise<ActiveRun[]> {
  await checkPermission('commercial.followup', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const runs = await prisma.crmSequenceRun.findMany({
      where: {
        companyId,
        status: 'ACTIVE',
        ...(target.opportunityId ? { opportunityId: target.opportunityId } : targetWhere(target)),
      },
      orderBy: { startedAt: 'asc' },
      select: {
        id: true,
        currentStep: true,
        sequence: { select: { name: true, _count: { select: { steps: true } } } },
      },
    });
    return runs.map((r) => ({
      id: r.id,
      sequenceName: r.sequence.name,
      // Si se editó la secuencia y quedó con menos pasos, no mostrar "paso 4 de 3"
      step: Math.min(r.currentStep, r.sequence._count.steps),
      total: r.sequence._count.steps,
    }));
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener las secuencias en curso', { target });
  }
}
