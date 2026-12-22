import type { BankMovementType } from '@/generated/prisma/enums';

import type { RowDestination } from './destination';

export const MOVEMENT_TYPE_LABELS: Partial<Record<BankMovementType, string>> = {
  DEPOSIT: 'Depósito',
  TRANSFER_IN: 'Transferencia recibida',
  INTEREST: 'Interés',
  WITHDRAWAL: 'Extracción',
  TRANSFER_OUT: 'Transferencia enviada',
  DEBIT: 'Débito',
  FEE: 'Comisión',
};

export const DESTINATION_LABELS: Record<RowDestination, string> = {
  ACCOUNT: 'Cuenta contable',
  PAYMENT_ORDER: 'Orden de pago',
  RECEIPT: 'Recibo',
  NONE: 'Sin asiento',
};
