import type { prisma } from '@/shared/lib/prisma';

// Tipo para el cliente de transacción de Prisma
export type PrismaTransactionClient = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export interface JournalEntryLineInput {
  accountId: string;
  debit: number;
  credit: number;
  description: string;
  customerId?: string;
  supplierId?: string;
  costCenterId?: string;
  currency?: string;
  originalAmount?: number;
  exchangeRate?: number;
}
