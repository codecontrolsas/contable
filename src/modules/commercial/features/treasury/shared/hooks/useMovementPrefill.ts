import type { MovementPrefill } from '../bank-movement-usage/types';

/** Pago bloqueado que toma el movimiento: transferencia por el importe y la cuenta del movimiento. */
export interface MovementLockedPayment {
  paymentMethod: 'TRANSFER';
  amount: string;
  bankAccountId: string;
  bankMovementId: string;
}

export interface MovementFormDefaults {
  partyId: string | null;
  date: Date | undefined;
  payments: MovementLockedPayment[] | undefined;
}

/**
 * Valores iniciales de una OP o recibo generado desde un movimiento bancario.
 * Sin movimiento devuelve valores vacíos para que el formulario use sus defaults.
 */
export function movementFormDefaults(fromMovement?: MovementPrefill): MovementFormDefaults {
  if (!fromMovement) return { partyId: null, date: undefined, payments: undefined };
  return {
    partyId: fromMovement.suggestedPartyId,
    date: new Date(fromMovement.date),
    payments: [
      {
        paymentMethod: 'TRANSFER',
        amount: fromMovement.amount.toFixed(2),
        bankAccountId: fromMovement.bankAccountId,
        bankMovementId: fromMovement.movementId,
      },
    ],
  };
}

/** ¿Este pago es el que toma el movimiento (y por lo tanto no se puede editar ni quitar)? */
export function isMovementPayment(
  fromMovement: MovementPrefill | undefined,
  payment: { bankMovementId?: string | null }
): boolean {
  return Boolean(fromMovement) && payment.bankMovementId === fromMovement?.movementId;
}
