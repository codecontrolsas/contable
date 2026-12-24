import { sequenceTag } from './sequence-rules';

/** Lo que hace falta de un compromiso para armar su etiqueta de secuencia. */
export const commitmentSequenceSelect = {
  sequenceStep: true,
  sequenceRun: { select: { sequence: { select: { name: true, _count: { select: { steps: true } } } } } },
} as const;

export type CommitmentSequenceRow = {
  sequenceStep?: number | null;
  sequenceRun?: { sequence: { name: string; _count: { steps: number } } } | null;
};

/** Etiqueta '<secuencia> <n>/<total>' de un compromiso que viene de una secuencia; null si no viene de una. */
export function commitmentSequenceTag(row: CommitmentSequenceRow): string | null {
  const step = row.sequenceStep;
  const sequence = row.sequenceRun?.sequence;
  if (step == null || !sequence) return null;
  return sequenceTag(sequence.name, step, sequence._count.steps);
}
