/**
 * Ventas (demo): recibos de cobro, cheques de terceros y sus movimientos de caja y banco.
 */
import type { EntryLineInput } from './context';
import { d, r2 } from './context';
import type { Customer, InvoiceRef, SalesSeed } from './sales-common';
import { updateInvoiceStatus } from './sales-documents';

type Payment = { amount: number } & (
  | { method: 'CASH' }
  | { method: 'TRANSFER'; bank: string; reference?: string }
  | { method: 'DEBIT_CARD'; bank: string; last4: string }
  | { method: 'CREDIT_CARD'; last4: string; reference?: string }
  | {
      method: 'CHECK' | 'ECHEQ';
      number: string;
      bankName: string;
      due: string;
      /** e-cheq: cuenta donde ingresó */
      bank?: string;
      drawer?: { name: string; taxId: string };
    }
);

const WITHHOLDING_ACCOUNTS = { IVA: '1.1.3.02', GANANCIAS: '1.1.3.03', IIBB: '1.1.3.04', SUSS: '1.1.3.05' } as const;

export interface CheckRef {
  id: string;
  number: string;
  bankName: string;
  drawerName: string;
  amount: number;
  status: string;
  /** Depósito: movimiento bancario y cuenta */
  bankMovementId?: string;
  bank?: SalesSeed['ctx']['refs']['bankAccounts'][number];
}

/** La app exige sesión abierta para cobrar en efectivo: una sesión por día de cobro, cerrada sin diferencia */
async function cashIncome(s: SalesSeed, day: string, amount: number, receiptNumber: string) {
  const { db, companyId, userId, refs } = s.ctx;
  const register = refs.cashRegisters.find((c) => c.code === 'CAJA-01')!;
  const sessionNumber = s.next('session/CAJA-01');
  const opening = s.cashBalance;
  const cashBalance = r2(opening + amount);
  s.cashBalance = cashBalance;
  const openedAt = new Date(`${day}T11:30:00.000Z`);
  const closedAt = new Date(`${day}T21:00:00.000Z`);
  const common = { companyId, cashRegisterId: register.id, createdBy: userId };
  const reference = `Sesión ${sessionNumber}`;
  await db.cashRegisterSession.create({
    data: {
      companyId,
      cashRegisterId: register.id,
      sessionNumber,
      status: 'CLOSED',
      openedAt,
      closedAt,
      openingBalance: opening,
      expectedBalance: cashBalance,
      actualBalance: cashBalance,
      difference: 0,
      closingNotes: 'Arqueo sin diferencias',
      openedBy: userId,
      closedBy: userId,
      createdAt: openedAt,
      movements: {
        create: [
          { ...common, type: 'OPENING', amount: opening, date: openedAt, description: `Apertura de sesión ${sessionNumber}`, reference },
          { ...common, type: 'INCOME', amount, date: d(day), description: `Cobro de ${receiptNumber}`, reference: receiptNumber },
          { ...common, type: 'CLOSING', amount: cashBalance, date: closedAt, description: `Cierre de sesión ${sessionNumber}`, reference },
        ],
      },
    },
  });
}

export async function createReceipt(
  s: SalesSeed,
  r: {
    date: string;
    customer: Customer;
    /** CANCELLED: anulado con su asiento todavía en borrador (la app lo elimina) */
    status?: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
    items: { invoice: InvoiceRef; amount: number }[];
    payments: Payment[];
    withholdings?: { tax: keyof typeof WITHHOLDING_ACCOUNTS; rate: number; amount: number; certificate: string }[];
    notes?: string;
  }
): Promise<CheckRef[]> {
  const { db, companyId, userId, refs } = s.ctx;
  const status = r.status ?? 'CONFIRMED';
  const date = d(r.date);
  const withholdings = r.withholdings ?? [];
  const total = r2(r.items.reduce((sum, i) => sum + i.amount, 0));
  const covered = r2([...r.payments, ...withholdings].reduce((sum, p) => sum + p.amount, 0));
  if (covered !== total) throw new Error(`Recibo ${r.date}: pagos ${covered} ≠ total ${total}`);
  for (const i of r.items) {
    if (i.amount > i.invoice.pending) throw new Error(`Recibo ${r.date}: supera el saldo de ${i.invoice.fullNumber}`);
  }

  const number = s.next('receipt');
  const fullNumber = `R-${String(number).padStart(5, '0')}`;
  const receipt = await db.receipt.create({
    data: {
      companyId,
      customerId: r.customer.id,
      number,
      fullNumber,
      date,
      totalAmount: total,
      notes: r.notes ?? null,
      status,
      createdBy: userId,
      createdAt: date,
      confirmedBy: status === 'DRAFT' ? null : userId,
      confirmedAt: status === 'DRAFT' ? null : date,
      items: { create: r.items.map((i) => ({ invoiceId: i.invoice.id, amount: i.amount })) },
      withholdings: {
        create: withholdings.map((w) => ({ taxType: w.tax, rate: w.rate, amount: w.amount, certificateNumber: w.certificate })),
      },
    },
    select: { id: true },
  });

  const entryLines: EntryLineInput[] = [];
  const checks: CheckRef[] = [];
  for (const p of r.payments) {
    const isCheck = p.method === 'CHECK' || p.method === 'ECHEQ';
    const bank = 'bank' in p && p.bank ? s.bank(p.bank) : undefined;
    const register = p.method === 'CASH' ? refs.cashRegisters.find((c) => c.code === 'CAJA-01')! : undefined;
    const drawer = isCheck ? (p.drawer ?? { name: r.customer.name, taxId: r.customer.taxId }) : undefined;
    const payment = await db.receiptPayment.create({
      data: {
        receiptId: receipt.id,
        paymentMethod: p.method,
        amount: p.amount,
        cashRegisterId: register?.id ?? null,
        bankAccountId: bank?.id ?? null,
        cardLast4: 'last4' in p ? p.last4 : null,
        reference: 'reference' in p ? (p.reference ?? null) : null,
        checkNumber: isCheck ? p.number : null,
        checkBankName: isCheck ? p.bankName : null,
        checkIssueDate: isCheck ? date : null,
        checkDueDate: isCheck ? d(p.due) : null,
        checkDrawerName: drawer?.name ?? null,
        checkDrawerTaxId: drawer?.taxId ?? null,
      },
      select: { id: true },
    });
    if (status === 'DRAFT') continue;

    if (isCheck && drawer) {
      const checkStatus = status === 'CANCELLED' ? 'VOIDED' : 'PORTFOLIO';
      const check = await db.check.create({
        data: {
          companyId,
          type: 'THIRD_PARTY',
          status: checkStatus,
          isElectronic: p.method === 'ECHEQ',
          checkNumber: p.number,
          bankName: p.bankName,
          amount: p.amount,
          issueDate: date,
          dueDate: d(p.due),
          drawerName: drawer.name,
          drawerTaxId: drawer.taxId,
          customerId: r.customer.id,
          bankAccountId: p.method === 'ECHEQ' ? (bank?.id ?? null) : null,
          receiptPaymentId: payment.id,
          createdBy: userId,
          createdAt: date,
        },
        select: { id: true },
      });
      checks.push({
        id: check.id,
        number: p.number,
        bankName: p.bankName,
        drawerName: drawer.name,
        amount: p.amount,
        status: checkStatus,
      });
      entryLines.push({ account: '1.1.1.05', debit: p.amount, description: `Valores a depositar - ${fullNumber}` });
    } else if (status === 'CANCELLED') {
      throw new Error('El recibo anulado de la demo sólo contempla cheques');
    } else if (register) {
      await cashIncome(s, r.date, p.amount, fullNumber);
      entryLines.push({ account: register.accountCode, debit: p.amount, description: `Cobro en efectivo - ${fullNumber}` });
    } else if (bank) {
      await db.bankMovement.create({
        data: {
          companyId,
          bankAccountId: bank.id,
          type: 'DEPOSIT',
          amount: p.amount,
          date,
          description: `Cobro de ${fullNumber}`,
          reference: fullNumber,
          receiptId: receipt.id,
          reconciled: true,
          reconciledAt: date,
          reconciledBy: userId,
          createdBy: userId,
          createdAt: date,
        },
      });
      await db.bankAccount.update({ where: { id: bank.id }, data: { balance: { increment: p.amount } } });
      entryLines.push({ account: bank.accountCode, debit: p.amount, description: `Cobro bancario - ${fullNumber}` });
    } else {
      // Tarjeta de crédito: queda a cobrar hasta la liquidación (la app no le asigna cuenta contable)
      entryLines.push({ account: '1.1.2.03', debit: p.amount, description: `Cobro con tarjeta - ${fullNumber}` });
    }
  }
  if (status !== 'CONFIRMED') return checks;

  for (const i of r.items) {
    i.invoice.pending = r2(i.invoice.pending - i.amount);
    await updateInvoiceStatus(s, i.invoice);
  }
  const journalEntryId = await s.ctx.postEntry({
    date,
    description: `Recibo de cobro ${fullNumber}`,
    lines: [
      ...entryLines,
      ...withholdings.map((w) => ({
        account: WITHHOLDING_ACCOUNTS[w.tax],
        debit: w.amount,
        description: `Ret. ${w.tax} sufrida - ${fullNumber}`,
      })),
      {
        account: '1.1.2.01',
        credit: total,
        description: `Recibo de cobro ${fullNumber} - ${r.customer.name}`,
        customerId: r.customer.id,
      },
    ],
  });
  await db.receipt.update({ where: { id: receipt.id }, data: { journalEntryId } });
  return checks;
}

// ---------- Ciclo de vida del cheque ----------
// Los asientos siguen el esquema de integrations/treasury (depósito y rechazo).

export async function depositCheck(s: SalesSeed, check: CheckRef, bankName: string, day: string) {
  const { db, companyId, userId } = s.ctx;
  const bank = s.bank(bankName);
  const movement = await db.bankMovement.create({
    data: {
      companyId,
      bankAccountId: bank.id,
      type: 'CHECK',
      amount: check.amount,
      date: d(day),
      description: `Depósito cheque N° ${check.number} - ${check.drawerName}`,
      reference: check.number,
      createdBy: userId,
      createdAt: d(day),
    },
    select: { id: true },
  });
  await db.bankAccount.update({ where: { id: bank.id }, data: { balance: { increment: check.amount } } });
  await db.check.update({
    where: { id: check.id },
    data: { status: 'DEPOSITED', bankAccountId: bank.id, bankMovementId: movement.id, depositedAt: d(day) },
  });
  await s.ctx.postEntry({
    date: d(day),
    description: `Depósito cheque Nº ${check.number} — ${check.bankName}`,
    lines: [
      { account: bank.accountCode, debit: check.amount, description: `Depósito cheque ${check.number} en ${bank.bankName}` },
      { account: '1.1.1.05', credit: check.amount, description: `Cheque Nº ${check.number} — ${check.bankName}` },
    ],
  });
  Object.assign(check, { status: 'DEPOSITED', bankMovementId: movement.id, bank });
}

export async function clearCheck(s: SalesSeed, check: CheckRef, day: string) {
  const { db, userId } = s.ctx;
  await db.bankMovement.update({
    where: { id: check.bankMovementId },
    data: { reconciled: true, reconciledAt: d(day), reconciledBy: userId },
  });
  await db.check.update({ where: { id: check.id }, data: { status: 'CLEARED', clearedAt: d(day) } });
  check.status = 'CLEARED';
}

/** Rechazo: se elimina el movimiento bancario del depósito y la deuda pasa a Cheques Rechazados */
export async function rejectCheck(s: SalesSeed, check: CheckRef, customer: Customer, day: string, reason: string) {
  const { db } = s.ctx;
  if (!check.bank || !check.bankMovementId) throw new Error('Sólo se rechazan cheques depositados');
  await db.check.update({
    where: { id: check.id },
    data: { status: 'REJECTED', rejectedAt: d(day), rejectionReason: reason, bankMovementId: null },
  });
  await db.bankMovement.delete({ where: { id: check.bankMovementId } });
  await db.bankAccount.update({ where: { id: check.bank.id }, data: { balance: { decrement: check.amount } } });
  await s.ctx.postEntry({
    date: d(day),
    description: `Rechazo cheque Nº ${check.number} — ${check.bankName}`,
    lines: [
      {
        account: '1.1.2.02',
        debit: check.amount,
        description: `Cheque rechazado Nº ${check.number} — ${check.bankName}`,
        customerId: customer.id,
      },
      { account: check.bank.accountCode, credit: check.amount, description: `Cheque rechazado Nº ${check.number}` },
    ],
  });
  check.status = 'REJECTED';
}
