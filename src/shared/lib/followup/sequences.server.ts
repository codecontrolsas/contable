import 'server-only';

import type { Prisma } from '@/generated/prisma/client';
import type {
  CrmSequenceAction,
  CrmSequenceStopReason,
  CrmSequenceTrigger,
} from '@/generated/prisma/enums';
import { sequenceStopReasonLabels } from '@/shared/utils/mappers';
import { dateFromKey, dateKey } from './dates';
import { recordCrmEvent, type FollowupDb } from './events.server';
import { DEFAULT_SEQUENCES } from './sequence-defaults';
import { nextStepOf, stepCommitmentDescription, stepDueKey } from './sequence-rules';

export type SequenceTarget = {
  leadId?: string | null;
  contractorId?: string | null;
  opportunityId?: string | null;
  quoteId?: string | null;
  subscriptionId?: string | null;
};

type RunLinks = {
  leadId: string | null;
  contractorId: string | null;
  opportunityId: string | null;
  quoteId: string | null;
};

const stepSelect = { order: true, action: true, description: true, offsetDays: true } as const;

/**
 * Clave de "sin duplicados": presupuesto (QUOTE_SENT), abono (RENEWAL) o lead/cliente/oportunidad.
 * `key` identifica al objetivo (para el lock); `where` lo busca entre los runs.
 */
function duplicateKey(
  trigger: CrmSequenceTrigger,
  target: SequenceTarget
): { key: string; where: Prisma.CrmSequenceRunWhereInput } | null {
  if (trigger === 'QUOTE_SENT' && target.quoteId)
    return { key: `quote:${target.quoteId}`, where: { quoteId: target.quoteId } };
  if (trigger === 'RENEWAL' && target.subscriptionId)
    return {
      key: `subscription:${target.subscriptionId}`,
      where: { subscriptionId: target.subscriptionId },
    };
  if (target.opportunityId)
    return {
      key: `opportunity:${target.opportunityId}`,
      where: { opportunityId: target.opportunityId },
    };
  if (target.contractorId)
    return {
      key: `contractor:${target.contractorId}`,
      where: { contractorId: target.contractorId },
    };
  if (target.leadId) return { key: `lead:${target.leadId}`, where: { leadId: target.leadId } };
  return null;
}

function runEvent(
  run: RunLinks,
  companyId: string,
  event: 'SEQUENCE_STARTED' | 'SEQUENCE_COMPLETED' | 'SEQUENCE_STOPPED',
  summary: string,
  createdBy: string
) {
  return {
    companyId,
    leadId: run.leadId,
    contractorId: run.contractorId,
    opportunityId: run.opportunityId,
    quoteId: run.quoteId,
    event,
    summary,
    createdBy,
  } as const;
}

/**
 * Arranca una secuencia sobre un objetivo: crea el run, el compromiso del paso 1 y el evento.
 * Devuelve null si la secuencia no existe / está inactiva / no tiene pasos, o si ya hay un run
 * ACTIVE de la misma secuencia para el mismo objetivo.
 * Debe llamarse dentro de una transacción: el lock advisory que serializa arranques concurrentes
 * del mismo objetivo se libera al commit (fuera de una transacción no protege nada).
 */
export async function startSequenceRun(
  db: FollowupDb,
  input: {
    companyId: string;
    sequenceId: string;
    target: SequenceTarget;
    createdBy: string;
    today: string;
    renewalEndKey?: string | null;
  }
): Promise<{ runId: string } | null> {
  const { companyId, sequenceId, target, createdBy, today } = input;
  const sequence = await db.crmSequence.findFirst({
    where: { id: sequenceId, companyId, isActive: true, deletedAt: null },
    select: {
      id: true,
      name: true,
      trigger: true,
      steps: { orderBy: { order: 'asc' }, select: stepSelect },
    },
  });
  if (!sequence || sequence.steps.length === 0) return null;

  const dupe = duplicateKey(sequence.trigger, target);
  if (dupe) {
    // Serializa arranques concurrentes del mismo objetivo hasta el fin de la transacción.
    const lockKey = `crm-seq:${sequenceId}:${dupe.key}`;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    const existing = await db.crmSequenceRun.findFirst({
      where: { companyId, sequenceId, status: 'ACTIVE', ...dupe.where },
      select: { id: true },
    });
    if (existing) return null;
  }

  const links: RunLinks = {
    leadId: target.leadId ?? null,
    contractorId: target.contractorId ?? null,
    opportunityId: target.opportunityId ?? null,
    quoteId: target.quoteId ?? null,
  };
  const first = sequence.steps[0];
  const run = await db.crmSequenceRun.create({
    data: {
      companyId,
      sequenceId,
      ...links,
      subscriptionId: target.subscriptionId ?? null,
      currentStep: first.order,
      createdBy,
    },
    select: { id: true },
  });
  await db.crmCommitment.create({
    data: {
      companyId,
      party: 'US',
      description: stepCommitmentDescription(first.action, first.description),
      dueDate: dateFromKey(
        stepDueKey({
          trigger: sequence.trigger,
          offsetDays: first.offsetDays,
          fromKey: today,
          renewalEndKey: input.renewalEndKey ?? null,
          today,
        })
      ),
      leadId: links.leadId,
      contractorId: links.contractorId,
      opportunityId: links.opportunityId,
      sequenceRunId: run.id,
      sequenceStep: first.order,
      createdBy,
    },
    select: { id: true },
  });
  await recordCrmEvent(
    db,
    runEvent(
      links,
      companyId,
      'SEQUENCE_STARTED',
      `Secuencia iniciada: ${sequence.name}`,
      createdBy
    )
  );
  return { runId: run.id };
}

/** Arranca la secuencia automática (isActive + autoStart) de un disparador, si la empresa tiene una. */
export async function autoStartSequence(
  db: FollowupDb,
  input: {
    companyId: string;
    trigger: Exclude<CrmSequenceTrigger, 'MANUAL'>;
    target: SequenceTarget;
    createdBy: string;
    today: string;
    renewalEndKey?: string | null;
  }
): Promise<{ runId: string } | null> {
  const { trigger, ...rest } = input;
  const sequence = await db.crmSequence.findFirst({
    where: { companyId: input.companyId, trigger, isActive: true, autoStart: true, deletedAt: null },
    orderBy: { name: 'asc' },
    select: { id: true },
  });
  if (!sequence) return null;
  return startSequenceRun(db, { ...rest, sequenceId: sequence.id });
}

/**
 * Al cumplir un compromiso de un run: avanza el run y crea el compromiso del paso siguiente
 * (o completa el run si era el último). null si el compromiso no es de un run o el run ya no
 * está en ese paso (otra llamada lo avanzó antes).
 */
export async function advanceSequenceOnCommitmentDone(
  db: FollowupDb,
  input: {
    companyId: string;
    commitmentId: string;
    completedKey: string;
    createdBy: string;
    today: string;
  }
): Promise<{ nextDueKey: string; action: CrmSequenceAction } | null> {
  const { companyId, commitmentId, completedKey, createdBy, today } = input;
  const commitment = await db.crmCommitment.findFirst({
    where: { id: commitmentId, companyId },
    select: {
      sequenceStep: true,
      sequenceRun: {
        select: {
          id: true,
          leadId: true,
          contractorId: true,
          opportunityId: true,
          quoteId: true,
          subscription: { select: { endDate: true } },
          sequence: {
            select: {
              name: true,
              trigger: true,
              steps: { orderBy: { order: 'asc' }, select: stepSelect },
            },
          },
        },
      },
    },
  });
  const run = commitment?.sequenceRun;
  const step = commitment?.sequenceStep;
  if (!run || step == null) return null;

  const next = nextStepOf(run.sequence.steps, step);
  const moved = await db.crmSequenceRun.updateMany({
    where: { id: run.id, status: 'ACTIVE', currentStep: step },
    data: next ? { currentStep: next.order } : { status: 'COMPLETED', endedAt: new Date() },
  });
  if (moved.count === 0) return null;

  if (!next) {
    await recordCrmEvent(
      db,
      runEvent(
        run,
        companyId,
        'SEQUENCE_COMPLETED',
        `Secuencia completada: ${run.sequence.name}`,
        createdBy
      )
    );
    return null;
  }

  const nextDueKey = stepDueKey({
    trigger: run.sequence.trigger,
    offsetDays: next.offsetDays,
    fromKey: completedKey,
    renewalEndKey: run.subscription ? dateKey(run.subscription.endDate) : null,
    today,
  });
  await db.crmCommitment.create({
    data: {
      companyId,
      party: 'US',
      description: stepCommitmentDescription(next.action, next.description),
      dueDate: dateFromKey(nextDueKey),
      leadId: run.leadId,
      contractorId: run.contractorId,
      opportunityId: run.opportunityId,
      sequenceRunId: run.id,
      sequenceStep: next.order,
      createdBy,
    },
    select: { id: true },
  });
  return { nextDueKey, action: next.action };
}

/** Detiene los runs ACTIVE que cumplan el filtro: cancela sus compromisos pendientes y registra el evento. */
export async function stopSequenceRuns(
  db: FollowupDb,
  input: {
    companyId: string;
    where: {
      runId?: string;
      opportunityId?: string;
      quoteId?: string;
      leadId?: string;
      subscriptionId?: string;
      sequenceId?: string;
      trigger?: CrmSequenceTrigger;
    };
    reason: CrmSequenceStopReason;
    createdBy: string;
  }
): Promise<number> {
  const { companyId, where, reason, createdBy } = input;
  const runs = await db.crmSequenceRun.findMany({
    where: {
      companyId,
      status: 'ACTIVE',
      ...(where.runId && { id: where.runId }),
      ...(where.opportunityId && { opportunityId: where.opportunityId }),
      ...(where.quoteId && { quoteId: where.quoteId }),
      ...(where.leadId && { leadId: where.leadId }),
      ...(where.subscriptionId && { subscriptionId: where.subscriptionId }),
      ...(where.sequenceId && { sequenceId: where.sequenceId }),
      ...(where.trigger && { sequence: { trigger: where.trigger } }),
    },
    select: {
      id: true,
      leadId: true,
      contractorId: true,
      opportunityId: true,
      quoteId: true,
      sequence: { select: { name: true } },
    },
  });

  let stopped = 0;
  for (const run of runs) {
    const res = await db.crmSequenceRun.updateMany({
      where: { id: run.id, status: 'ACTIVE' },
      data: { status: 'STOPPED', stopReason: reason, endedAt: new Date() },
    });
    if (res.count === 0) continue;
    stopped += 1;
    await db.crmCommitment.updateMany({
      where: { sequenceRunId: run.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    await recordCrmEvent(
      db,
      runEvent(
        run,
        companyId,
        'SEQUENCE_STOPPED',
        `Secuencia detenida: ${run.sequence.name} (${sequenceStopReasonLabels[reason]})`,
        createdBy
      )
    );
  }
  return stopped;
}

/**
 * Crea las secuencias de entrada si la empresa no tiene ninguna.
 * Debe llamarse dentro de una transacción: el lock advisory que evita duplicados concurrentes
 * se libera al commit (fuera de una transacción no protege nada).
 */
export async function ensureDefaultSequences(db: FollowupDb, companyId: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`crm-seq-defaults:${companyId}`}))`;
  const existing = await db.crmSequence.findFirst({ where: { companyId }, select: { id: true } });
  if (existing) return;
  for (const def of DEFAULT_SEQUENCES) {
    await db.crmSequence.create({
      data: {
        companyId,
        name: def.name,
        trigger: def.trigger,
        autoStart: def.autoStart,
        createdBy: 'system',
        steps: {
          create: def.steps.map((s, i) => ({
            order: i + 1,
            action: s.action,
            description: s.description,
            offsetDays: s.offsetDays,
          })),
        },
      },
      select: { id: true },
    });
  }
}
