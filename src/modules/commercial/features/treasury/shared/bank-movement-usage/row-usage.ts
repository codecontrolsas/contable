import { movementBlocker, type MovementUsageFacts } from './rules';
import type { MovementPrefill } from './types';

/** Datos de una fila de la tabla de movimientos (sin Decimal: apto para el cliente). */
export interface MovementRowFacts extends MovementUsageFacts {
  id: string;
  bankAccountId: string;
  amount: number;
  date: Date;
  description: string;
  ownEntryNumber: number | null;
  pendingDocument: 'PAYMENT_ORDER' | 'RECEIPT' | null;
  suggestedPartyId: string | null;
}

export interface MovementRowUsage {
  canGeneratePaymentOrder: boolean;
  canGenerateReceipt: boolean;
  canAssignAccount: boolean;
  reservedBy: string | null;
  pendingDocument: 'PAYMENT_ORDER' | 'RECEIPT' | null;
  ownEntryNumber: number | null;
  prefill: MovementPrefill;
}

export function buildMovementRowUsage(row: MovementRowFacts): MovementRowUsage {
  const canGeneratePaymentOrder = movementBlocker(row, 'OUTGOING') === null;
  const canGenerateReceipt = movementBlocker(row, 'INCOMING') === null;
  const reservedBy = row.reservedBy?.fullNumber ?? null;

  return {
    canGeneratePaymentOrder,
    canGenerateReceipt,
    canAssignAccount:
      (canGeneratePaymentOrder || canGenerateReceipt) && row.ownEntryNumber === null && reservedBy === null,
    reservedBy,
    pendingDocument: row.pendingDocument,
    ownEntryNumber: row.ownEntryNumber,
    prefill: {
      movementId: row.id,
      bankAccountId: row.bankAccountId,
      amount: row.amount,
      date: row.date,
      description: row.description,
      suggestedPartyId: row.suggestedPartyId,
      ownEntryNumber: row.ownEntryNumber,
    },
  };
}
