import type { MovementChoices, PaymentMovementOptions } from '../bank-movement-usage/types';

export const NEW_MOVEMENT = 'NEW';

export type MovementSelection = Record<string, string | typeof NEW_MOVEMENT>;

/** Hay una elección (un movimiento o "nuevo") para cada pago ofrecido */
export function isMovementChoiceComplete(options: PaymentMovementOptions[], choices: MovementSelection): boolean {
  return options.every((o) => Boolean(choices[o.paymentId]));
}

/** Lo que viaja al servidor: solo los pagos que toman un movimiento existente */
export function toMovementChoices(choices: MovementSelection): MovementChoices {
  const result: MovementChoices = {};
  for (const [paymentId, choice] of Object.entries(choices)) {
    if (choice && choice !== NEW_MOVEMENT) result[paymentId] = choice;
  }
  return result;
}
