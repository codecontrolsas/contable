import type { Prisma } from '@/generated/prisma/client';
import { computeInvoiceBalance, type InvoiceBalanceInput } from '@/shared/utils/invoice-balance';

const CREDIT_NOTES_SELECT = {
  creditNoteApplicationsReceived: { select: { amount: true, creditNoteId: true } },
  creditDebitNotes: { select: { id: true, voucherType: true, total: true, status: true } },
} as const;

/** Campos que necesita `salesPendingAmount`. Solo cuentan los recibos confirmados. */
export const SALES_BALANCE_SELECT = {
  total: true,
  receiptItems: {
    where: { receipt: { status: 'CONFIRMED' } },
    select: { amount: true },
  },
  ...CREDIT_NOTES_SELECT,
} satisfies Prisma.SalesInvoiceSelect;

/** Campos que necesita `purchasePendingAmount`. Solo cuentan las órdenes de pago confirmadas. */
export const PURCHASE_BALANCE_SELECT = {
  total: true,
  paymentOrderItems: {
    where: { paymentOrder: { status: 'CONFIRMED' } },
    select: { amount: true },
  },
  ...CREDIT_NOTES_SELECT,
} satisfies Prisma.PurchaseInvoiceSelect;

/** Campos que necesita `expensePendingAmount`. */
export const EXPENSE_BALANCE_SELECT = {
  amount: true,
  paymentOrderItems: {
    where: { paymentOrder: { status: 'CONFIRMED' } },
    select: { amount: true },
  },
} satisfies Prisma.ExpenseSelect;

type Amount = InvoiceBalanceInput['total'];
type Payments = Array<{ amount: Amount }>;

/** Redondea a centavos para que un resto de punto flotante no cuente como deuda. */
const toCents = (amount: number) => Math.round(amount * 100) / 100;

export function salesPendingAmount(invoice: InvoiceBalanceInput): number {
  return toCents(computeInvoiceBalance(invoice).pendingAmount);
}

export function purchasePendingAmount(
  invoice: Omit<InvoiceBalanceInput, 'receiptItems'> & { paymentOrderItems: Payments }
): number {
  return salesPendingAmount({ ...invoice, receiptItems: invoice.paymentOrderItems });
}

export function expensePendingAmount(expense: {
  amount: Amount;
  paymentOrderItems: Payments;
}): number {
  const paid = expense.paymentOrderItems.reduce((sum, item) => sum + Number(item.amount), 0);
  return toCents(Number(expense.amount) - paid);
}
