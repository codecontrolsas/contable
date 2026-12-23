import type { BankMovementType } from '@/generated/prisma/enums';
import { FUNDS_MOVING_PAYMENT_METHODS } from '../validators';
import type { MovementDirection, MovementDocumentKind } from './types';

export const OUTGOING_DOCUMENT_TYPES = ['WITHDRAWAL', 'TRANSFER_OUT', 'DEBIT'] as const;
export const INCOMING_DOCUMENT_TYPES = ['DEPOSIT', 'TRANSFER_IN'] as const;
export const MATCH_WINDOW_DAYS = 5;

export interface MovementUsageFacts {
  currency: string;
  type: BankMovementType;
  paymentOrderId: string | null;
  receiptId: string | null;
  hasCheck: boolean;
  reservedBy: { paymentId: string; fullNumber: string } | null;
  /** Pata de una transferencia entre cuentas propias: ya tiene el asiento de la transferencia. */
  internalTransfer: boolean;
}

export const INTERNAL_TRANSFER_MESSAGE = 'Es una transferencia entre cuentas propias';

export function directionOf(kind: MovementDocumentKind): MovementDirection {
  return kind === 'PAYMENT_ORDER' ? 'OUTGOING' : 'INCOMING';
}

/** Devuelve el motivo por el que el movimiento no se puede usar, o null si está libre. */
export function movementBlocker(
  facts: MovementUsageFacts,
  direction: MovementDirection,
  ownPaymentIds: string[] = []
): string | null {
  if (facts.currency !== 'ARS') return 'Solo se pueden usar movimientos de cuentas en pesos';
  if (facts.paymentOrderId || facts.receiptId) return 'El movimiento ya está vinculado a un documento';
  if (facts.hasCheck) return 'El movimiento es de un cheque: se gestiona desde Cheques';
  if (facts.internalTransfer) return INTERNAL_TRANSFER_MESSAGE;

  const allowed: readonly string[] =
    direction === 'OUTGOING' ? OUTGOING_DOCUMENT_TYPES : INCOMING_DOCUMENT_TYPES;
  if (!allowed.includes(facts.type)) {
    return direction === 'OUTGOING'
      ? 'Solo los egresos (extracción, transferencia enviada o débito) pueden generar una orden de pago'
      : 'Solo los ingresos (depósito o transferencia recibida) pueden generar un recibo';
  }

  if (facts.reservedBy && !ownPaymentIds.includes(facts.reservedBy.paymentId)) {
    return `El movimiento está reservado por ${facts.reservedBy.fullNumber} (borrador)`;
  }
  return null;
}

/**
 * Motivo por el que no se puede asignar una cuenta contable al movimiento, o null si se puede.
 * Vale para cualquier tipo de movimiento libre en pesos, sin importar el sentido.
 */
export function assignAccountBlocker(facts: MovementUsageFacts, hasOwnEntry: boolean): string | null {
  if (facts.currency !== 'ARS') return 'Solo se pueden usar movimientos de cuentas en pesos';
  if (facts.paymentOrderId || facts.receiptId) return 'El movimiento ya está vinculado a un documento';
  if (facts.hasCheck || facts.type === 'CHECK') return 'El movimiento es de un cheque: se gestiona desde Cheques';
  if (facts.internalTransfer) return INTERNAL_TRANSFER_MESSAGE;
  if (facts.reservedBy) return `El movimiento está reservado por ${facts.reservedBy.fullNumber} (borrador)`;
  if (hasOwnEntry) return 'El movimiento ya tiene asiento propio';
  return null;
}

interface ReceiptPaymentLike {
  paymentMethod: string;
  bankAccountId: string | null;
  amount: number;
  bankMovementId: string | null;
}

interface ReceiptMovementLike {
  id: string;
  bankAccountId: string;
  amount: number;
  type: BankMovementType;
}

/**
 * Separa los movimientos de un recibo anulado: los depósitos que el propio recibo creó
 * se contramueven (created); los tomados o vinculados a mano solo se liberan (reused).
 */
export function splitReceiptMovements(
  payments: ReceiptPaymentLike[],
  movements: ReceiptMovementLike[]
): { created: string[]; reused: string[] } {
  const linkedIds = new Set(
    payments.map((p) => p.bankMovementId).filter((id): id is string => id !== null)
  );
  const pending = payments.filter(
    (p) =>
      FUNDS_MOVING_PAYMENT_METHODS.includes(p.paymentMethod) &&
      p.bankAccountId !== null &&
      p.bankMovementId === null
  );

  const created: string[] = [];
  const reused: string[] = [];
  for (const movement of movements) {
    if (linkedIds.has(movement.id)) {
      reused.push(movement.id);
      continue;
    }
    const idx =
      movement.type === 'DEPOSIT'
        ? pending.findIndex(
            (p) => p.bankAccountId === movement.bankAccountId && p.amount === movement.amount
          )
        : -1;
    if (idx >= 0) {
      pending.splice(idx, 1);
      created.push(movement.id);
    } else {
      reused.push(movement.id);
    }
  }
  return { created, reused };
}
