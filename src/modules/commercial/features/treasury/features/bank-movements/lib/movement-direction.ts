import type { BankMovementType } from '@/generated/prisma/enums';

const INCOME_TYPES: readonly string[] = ['DEPOSIT', 'TRANSFER_IN', 'INTEREST', 'CHECK'];

/** Tipos de movimiento que aumentan el saldo de la cuenta (debe en el banco, haber en la contrapartida). */
export function isIncomeBankMovementType(type: BankMovementType | string): boolean {
  return INCOME_TYPES.includes(type);
}
