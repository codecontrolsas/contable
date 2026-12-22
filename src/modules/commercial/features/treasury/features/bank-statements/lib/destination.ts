import type { BankMovementType } from '@/generated/prisma/enums';
import type { MergedStatementRow } from './types';

export type RowDestination = 'ACCOUNT' | 'PAYMENT_ORDER' | 'RECEIPT' | 'NONE';

const isIncome = (amount: number | null) => (amount ?? 0) >= 0;

export function allowedMovementTypes(amount: number): BankMovementType[] {
  return isIncome(amount)
    ? ['DEPOSIT', 'TRANSFER_IN', 'INTEREST']
    : ['WITHDRAWAL', 'TRANSFER_OUT', 'DEBIT', 'FEE'];
}

export function allowedDestinations(amount: number): RowDestination[] {
  return isIncome(amount) ? ['ACCOUNT', 'RECEIPT', 'NONE'] : ['ACCOUNT', 'PAYMENT_ORDER', 'NONE'];
}

export function suggestDestination(row: MergedStatementRow): RowDestination {
  let suggested: RowDestination = 'NONE';
  const hasTaxId = !!row.counterpartyTaxId?.trim();
  switch (row.kind) {
    case 'FEE':
    case 'TAX':
    case 'INTEREST':
      suggested = 'ACCOUNT';
      break;
    case 'TRANSFER_OUT':
    case 'WITHDRAWAL':
    case 'DEBIT':
      if (hasTaxId) suggested = 'PAYMENT_ORDER';
      break;
    case 'TRANSFER_IN':
    case 'DEPOSIT':
      if (hasTaxId) suggested = 'RECEIPT';
      break;
    default:
      break;
  }
  return row.amount === null || allowedDestinations(row.amount).includes(suggested) ? suggested : 'NONE';
}

function baseMovementType(row: MergedStatementRow): BankMovementType {
  switch (row.kind) {
    case 'TRANSFER_IN':
      return 'TRANSFER_IN';
    case 'TRANSFER_OUT':
      return 'TRANSFER_OUT';
    case 'DEPOSIT':
    case 'CHECK_DEPOSIT':
      return 'DEPOSIT';
    case 'WITHDRAWAL':
      return 'WITHDRAWAL';
    case 'DEBIT':
    case 'TAX':
    case 'CHECK_DEBIT':
      return 'DEBIT';
    case 'FEE':
      return 'FEE';
    case 'INTEREST':
      return 'INTEREST';
    default:
      return isIncome(row.amount) ? 'DEPOSIT' : 'WITHDRAWAL';
  }
}

/** Tipo de movimiento sugerido; si el signo del importe no lo admite, se pasa al tipo equivalente del otro sentido. */
export function suggestMovementType(row: MergedStatementRow): BankMovementType {
  const type = baseMovementType(row);
  if (row.amount === null || allowedMovementTypes(row.amount).includes(type)) return type;
  if (isIncome(row.amount)) return type === 'TRANSFER_OUT' ? 'TRANSFER_IN' : 'DEPOSIT';
  if (type === 'TRANSFER_IN') return 'TRANSFER_OUT';
  if (type === 'INTEREST') return 'DEBIT';
  return 'WITHDRAWAL';
}
