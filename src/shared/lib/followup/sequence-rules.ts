import type { CrmSequenceAction, CrmSequenceTrigger } from '@/generated/prisma/enums';
import { sequenceActionLabels } from '@/shared/utils/mappers';
import { addDaysKey } from './dates';

/**
 * Fecha de vencimiento del compromiso de un paso.
 * RENEWAL cuenta hacia atrás desde el vencimiento del abono (nunca antes de hoy);
 * el resto cuenta hacia adelante desde la fecha de arranque.
 */
export function stepDueKey(input: {
  trigger: CrmSequenceTrigger;
  offsetDays: number;
  fromKey: string;
  renewalEndKey: string | null;
  today: string;
}): string {
  const { trigger, offsetDays, fromKey, renewalEndKey, today } = input;
  if (trigger === 'RENEWAL' && renewalEndKey) {
    const key = addDaysKey(renewalEndKey, -offsetDays);
    return key < today ? today : key;
  }
  return addDaysKey(fromKey, offsetDays);
}

/** Texto del compromiso de un paso: '<acción>: <descripción>'. */
export function stepCommitmentDescription(action: CrmSequenceAction, description: string): string {
  return `${sequenceActionLabels[action]}: ${description}`;
}

/** Etiqueta del compromiso: '<secuencia> <n>/<total>'. */
export function sequenceTag(name: string, step: number, total: number): string {
  return `${name} ${step}/${total}`;
}

/** Paso siguiente al de orden `currentOrder`, o null si era el último. */
export function nextStepOf<T extends { order: number }>(steps: T[], currentOrder: number): T | null {
  let next: T | null = null;
  for (const step of steps) {
    if (step.order > currentOrder && (next === null || step.order < next.order)) next = step;
  }
  return next;
}
