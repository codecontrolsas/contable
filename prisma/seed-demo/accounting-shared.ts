/**
 * Utilidades compartidas por los archivos accounting-*.ts
 */
import type { DemoContext } from './context';
import { d, r2 } from './context';

/** Tarea fechada: permite ordenar cronológicamente los asientos de distintos orígenes */
export interface DatedTask {
  /** YYYY-MM-DD */
  date: string;
  run: () => Promise<void>;
}

/** Último día del mes (month 1-12) como YYYY-MM-DD */
export function monthEnd(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** YYYY-MM-DD para el día indicado del mes */
export function dayOf(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

type MovementType = 'DEPOSIT' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'DEBIT' | 'INTEREST';
const INCOME_TYPES: MovementType[] = ['DEPOSIT', 'TRANSFER_IN', 'INTEREST'];

/**
 * Movimiento bancario que acompaña a un asiento manual contra un banco:
 * mantiene el saldo de tesorería igual al de la cuenta contable.
 */
export async function bankMovement(
  ctx: DemoContext,
  input: { accountCode: string; type: MovementType; amount: number; date: string; description: string; reference?: string }
) {
  const bank = ctx.refs.bankAccounts.find((b) => b.accountCode === input.accountCode);
  if (!bank) throw new Error(`No hay banco para la cuenta ${input.accountCode}`);
  const amount = r2(input.amount);
  // Conciliado hasta noviembre; diciembre queda pendiente para probar la conciliación
  const reconciled = input.date <= '2026-11-30';
  await ctx.db.bankMovement.create({
    data: {
      bankAccountId: bank.id,
      companyId: ctx.companyId,
      type: input.type,
      amount,
      date: d(input.date),
      description: input.description,
      reference: input.reference ?? null,
      reconciled,
      reconciledAt: reconciled ? d(input.date) : null,
      reconciledBy: reconciled ? ctx.userId : null,
      createdBy: ctx.userId,
    },
  });
  await ctx.db.bankAccount.update({
    where: { id: bank.id },
    data: { balance: INCOME_TYPES.includes(input.type) ? { increment: amount } : { decrement: amount } },
  });
}
