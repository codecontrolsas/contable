/**
 * Estado compartido y utilidades del dominio Compras y Tesorería (línea de tiempo, bancos y caja).
 */
import type { BankMovementType, PurchaseInvoiceStatus } from '../../src/generated/prisma/enums';
import { d, type DemoContext, type EntryLineInput, r2 } from './context';

/** Tipos de movimiento que suman al saldo (mismo criterio que la app) */
export const BANK_INCOME_TYPES: readonly BankMovementType[] = ['DEPOSIT', 'TRANSFER_IN', 'INTEREST', 'CHECK'];

export interface OrderRec {
  id: string;
  supplierId: string;
  lines: { id: string; code: string; qty: number; received: number; invoiced: number }[];
  installments: { id: string; number: number }[];
}

export interface InvoiceRec {
  id: string;
  fullNumber: string;
  supplierId: string;
  date: string;
  total: number;
  /** Pagado por OP confirmadas */
  paid: number;
  /** Compensado con notas de crédito */
  credited: number;
  isCreditNote: boolean;
  status: PurchaseInvoiceStatus;
  installmentId?: string;
}

export interface ExpenseRec {
  id: string;
  fullNumber: string;
  supplierId: string | null;
  total: number;
  paid: number;
}

export interface CashEvent {
  register: string;
  date: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  description: string;
  reference: string | null;
}

export interface OwnCheck {
  id: string;
  amount: number;
  bank: string;
  paymentOrderId: string;
}

export interface PurchasesState {
  ctx: DemoContext;
  companyName: string;
  companyTaxId: string | null;
  orders: Record<string, OrderRec>;
  invoices: Record<string, InvoiceRec>;
  expenses: Record<string, ExpenseRec>;
  /** Cheques propios entregados, por número (para su débito posterior) */
  ownChecks: Record<string, OwnCheck>;
  /** Movimientos de caja a volcar en las sesiones al final */
  cashEvents: CashEvent[];
  counters: { order: number; receiving: number; expense: number; paymentOrder: number };
  /** Agenda un paso en una fecha; se ejecutan en orden cronológico */
  at: (date: string, run: () => Promise<void>) => void;
  runTimeline: () => Promise<void>;
}

export async function createState(ctx: DemoContext): Promise<PurchasesState> {
  const company = await ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { name: true, taxId: true } });
  const steps: { date: string; run: () => Promise<void> }[] = [];
  return {
    ctx,
    companyName: company.name,
    companyTaxId: company.taxId,
    orders: {},
    invoices: {},
    expenses: {},
    ownChecks: {},
    cashEvents: [],
    counters: { order: 0, receiving: 0, expense: 0, paymentOrder: 0 },
    at: (date, run) => {
      steps.push({ date, run });
    },
    runTimeline: async () => {
      // sort() es estable: a igual fecha se respeta el orden de carga
      steps.sort((a, b) => a.date.localeCompare(b.date));
      for (const step of steps) await step.run();
    },
  };
}

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Compras demo: no existe ${label}`);
  return value;
}

export const pick = <T>(rec: Record<string, T>, key: string): T => must(rec[key], key);
export const supplier = (s: PurchasesState, code: string) => must(s.ctx.refs.suppliers.find((x) => x.code === code), code);
export const product = (s: PurchasesState, code: string) => must(s.ctx.refs.products.find((x) => x.code === code), code);
export const warehouse = (s: PurchasesState, code: string) => must(s.ctx.refs.warehouses.find((x) => x.code === code), code);
export const bank = (s: PurchasesState, name: string) => must(s.ctx.refs.bankAccounts.find((x) => x.bankName === name), name);
export const register = (s: PurchasesState, code: string) => must(s.ctx.refs.cashRegisters.find((x) => x.code === code), code);
export const card = (s: PurchasesState, name: string) => must(s.ctx.refs.cards.find((x) => x.name === name), name);
export const partner = (s: PurchasesState, name: string) => must(s.ctx.refs.partners.find((x) => x.name === name), name);
export const costCenter = (s: PurchasesState, name: string) => pick(s.ctx.costCenters, name);

/** Saldo pendiente: total - pagado - NC */
export const pendingOf = (i: { total: number; paid: number; credited?: number }) => r2(i.total - i.paid - (i.credited ?? 0));

export interface BankMoveInput {
  bank: string;
  type: BankMovementType;
  amount: number;
  date: string;
  description: string;
  reference?: string;
  paymentOrderId?: string;
  /** Por defecto: conciliado hasta noviembre, pendiente en diciembre */
  reconciled?: boolean;
  /** Contrapartida contable; sin ella no se genera asiento (ya lo generó otro documento) */
  counterpart?: Omit<EntryLineInput, 'debit' | 'credit'>;
}

/** Movimiento bancario con su asiento, igual que createBankMovement() */
export async function bankMove(s: PurchasesState, m: BankMoveInput): Promise<string> {
  const { db, companyId, userId, postEntry } = s.ctx;
  const account = bank(s, m.bank);
  const reconciled = m.reconciled ?? m.date < '2026-12-01';
  const movement = await db.bankMovement.create({
    data: {
      companyId,
      bankAccountId: account.id,
      type: m.type,
      amount: r2(m.amount),
      date: d(m.date),
      description: m.description,
      reference: m.reference ?? null,
      statementNumber: reconciled ? `EXT-${m.date.slice(0, 7)}` : null,
      paymentOrderId: m.paymentOrderId ?? null,
      reconciled,
      reconciledAt: reconciled ? d(m.date) : null,
      reconciledBy: reconciled ? userId : null,
      createdBy: userId,
    },
    select: { id: true },
  });
  if (m.counterpart) {
    const isIncome = BANK_INCOME_TYPES.includes(m.type);
    const side = (debit: boolean) => (debit ? { debit: m.amount } : { credit: m.amount });
    await postEntry({
      date: d(m.date),
      description: `Mov. bancario - ${m.description} (${m.bank})`,
      lines: [
        { account: account.accountCode, description: m.description, ...side(isIncome) },
        { description: m.description, ...m.counterpart, ...side(!isIncome) },
      ],
    });
  }
  return movement.id;
}

interface TransferInput {
  from: string;
  to: string;
  amount: number;
  date: string;
  description: string;
}

/** Transferencia entre cuentas bancarias: dos movimientos y un asiento */
export async function bankTransfer(s: PurchasesState, t: TransferInput) {
  const reference = `TRF-${t.date.replace(/-/g, '')}`;
  const base = { amount: t.amount, date: t.date, description: t.description, reference };
  await bankMove(s, { ...base, bank: t.from, type: 'TRANSFER_OUT' });
  await bankMove(s, { ...base, bank: t.to, type: 'TRANSFER_IN' });
  await s.ctx.postEntry({
    date: d(t.date),
    description: `Transferencia bancaria - ${t.description}`,
    lines: [
      { account: bank(s, t.to).accountCode, debit: t.amount, description: `Transferencia desde ${t.from}` },
      { account: bank(s, t.from).accountCode, credit: t.amount, description: `Transferencia a ${t.to}` },
    ],
  });
}

/** Reposición de caja desde el banco (to = código de caja) */
export async function bankToCash(s: PurchasesState, t: TransferInput) {
  const reference = `TRF-${t.date.replace(/-/g, '')}`;
  const base = { amount: t.amount, date: t.date, description: t.description, reference };
  await bankMove(s, { ...base, bank: t.from, type: 'TRANSFER_OUT' });
  s.cashEvents.push({ ...base, register: t.to, type: 'INCOME' });
  await s.ctx.postEntry({
    date: d(t.date),
    description: `Transferencia banco→caja - ${t.description}`,
    lines: [
      { account: register(s, t.to).accountCode, debit: t.amount, description: `Transferencia desde ${t.from}` },
      { account: bank(s, t.from).accountCode, credit: t.amount, description: `Transferencia a caja ${t.to}` },
    ],
  });
}

/** Depósito de efectivo de la caja en el banco (from = código de caja) */
export async function cashToBank(s: PurchasesState, t: TransferInput) {
  const reference = `DEP-${t.date.replace(/-/g, '')}`;
  const base = { amount: t.amount, date: t.date, description: t.description, reference };
  s.cashEvents.push({ ...base, register: t.from, type: 'EXPENSE' });
  await bankMove(s, { ...base, bank: t.to, type: 'DEPOSIT', counterpart: { account: register(s, t.from).accountCode } });
}

/** Egreso manual de caja imputado a gastos generales */
export async function cashExpense(s: PurchasesState, t: { register: string; amount: number; date: string; description: string; costCenter: string }) {
  s.cashEvents.push({ register: t.register, date: t.date, type: 'EXPENSE', amount: t.amount, description: t.description, reference: null });
  await s.ctx.postEntry({
    date: d(t.date),
    description: `Mov. de caja ${t.register} - ${t.description}`,
    lines: [
      { account: '5.2.01', debit: t.amount, description: t.description, costCenterId: costCenter(s, t.costCenter) },
      { account: register(s, t.register).accountCode, credit: t.amount, description: t.description },
    ],
  });
}

/** Saldo de cada cuenta = suma firmada de TODOS sus movimientos (el saldo inicial es uno más) */
export async function refreshBankBalances(s: PurchasesState) {
  const { db, refs } = s.ctx;
  for (const account of refs.bankAccounts) {
    const byType = await db.bankMovement.groupBy({ by: ['type'], where: { bankAccountId: account.id }, _sum: { amount: true } });
    const balance = byType.reduce((sum, g) => sum + (BANK_INCOME_TYPES.includes(g.type) ? 1 : -1) * Number(g._sum.amount ?? 0), 0);
    await db.bankAccount.update({ where: { id: account.id }, data: { balance: r2(balance) } });
  }
}
