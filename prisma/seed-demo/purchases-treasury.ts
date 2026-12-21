/**
 * Tesorería: órdenes de pago, cheques propios, cuotas de tarjeta, sesiones de caja y proyecciones.
 */
import type { PaymentMethod, ProjectionCategory, ProjectionStatus, ProjectionType } from '../../src/generated/prisma/enums';
import { d, type EntryLineInput, r2 } from './context';
import { refreshInvoiceStatus } from './purchases-docs';
import { bank, bankMove, card, costCenter, partner, pendingOf, pick, type PurchasesState, register, supplier } from './purchases-lib';

// ---------------------------------------------------------------- Órdenes de pago

export type PaymentInput =
  | { method: 'CASH'; register: string; amount?: number }
  | { method: 'TRANSFER'; bank: string; amount?: number }
  | { method: 'DEBIT_CARD'; bank: string; card: string; amount?: number }
  | { method: 'CREDIT_CARD'; card: string; installments: number; amount?: number }
  | { method: 'CHECK' | 'ECHEQ'; bank: string; number: string; due: string; amount?: number }
  | { method: 'CHECK' | 'ECHEQ'; endorsedCheckId: string; amount: number };

export interface PaymentOrderInput {
  date: string;
  supplier?: string;
  /** Devolución a un socio: salda sus N cuotas pendientes más próximas */
  partner?: { name: string; installments: number };
  /** Sin amount se paga todo el saldo */
  items?: { invoice?: string; expense?: string; amount?: number }[];
  /** A lo sumo un pago sin amount: toma el resto */
  payments: PaymentInput[];
  /** base = neto sujeto a retención (ya descontado el mínimo no sujeto) */
  withholdings?: { regime: string; base: number }[];
  status?: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  notes?: string;
}

let certificate = 0;

export async function createPaymentOrder(s: PurchasesState, p: PaymentOrderInput) {
  const { db, companyId, userId, refs, postEntry } = s.ctx;
  const status = p.status ?? 'CONFIRMED';
  const number = ++s.counters.paymentOrder;
  const fullNumber = `OP-${String(number).padStart(5, '0')}`;
  const sup = p.supplier ? supplier(s, p.supplier) : undefined;

  const items = (p.items ?? []).map((i) => {
    const invoice = i.invoice ? pick(s.invoices, i.invoice) : undefined;
    const expense = i.expense ? pick(s.expenses, i.expense) : undefined;
    const doc = invoice ?? expense;
    if (!doc) throw new Error('Item de OP sin documento');
    const amount = i.amount ?? pendingOf(doc);
    if (amount <= 0 || amount > pendingOf(doc)) throw new Error(`${fullNumber}: importe inválido para ${doc.fullNumber}`);
    return { invoice, expense, amount };
  });
  const beneficiary = p.partner ? partner(s, p.partner.name) : undefined;
  const settled = beneficiary
    ? await db.paymentOrderInstallment.findMany({
        where: { companyId, partnerId: beneficiary.id, status: 'PENDING', settledByPaymentOrderId: null },
        orderBy: { dueDate: 'asc' },
        take: p.partner?.installments,
        select: { id: true, amount: true, number: true, paymentOrderId: true },
      })
    : [];
  const total = r2(items.reduce((a, i) => a + i.amount, 0) + settled.reduce((a, i) => a + Number(i.amount), 0));

  const withholdings = (p.withholdings ?? []).map((w) => {
    const regime = refs.withholdingRegimes.find((r) => r.name === w.regime);
    if (!regime) throw new Error(`Régimen ${w.regime} inexistente`);
    return { taxType: regime.tax, rate: regime.rate, amount: r2((w.base * regime.rate) / 100), accountCode: regime.accountCode };
  });
  const fixed = p.payments.reduce((a, x) => a + (x.amount ?? 0), 0) + withholdings.reduce((a, w) => a + w.amount, 0);
  const payments = p.payments.map((x) => ({ ...x, amount: x.amount ?? r2(total - fixed) }));
  const covered = r2(payments.reduce((a, x) => a + x.amount, 0) + withholdings.reduce((a, w) => a + w.amount, 0));
  if (total <= 0 || covered !== total) throw new Error(`${fullNumber}: pagos ${covered} ≠ total ${total}`);

  const order = await db.paymentOrder.create({
    data: {
      companyId,
      supplierId: sup?.id ?? null,
      partnerId: beneficiary?.id ?? null,
      number,
      fullNumber,
      date: d(p.date),
      totalAmount: total,
      notes: p.notes ?? null,
      status,
      createdBy: userId,
      confirmedBy: status === 'CONFIRMED' ? userId : null,
      confirmedAt: status === 'CONFIRMED' ? d(p.date) : null,
      items: { create: items.map((i) => ({ invoiceId: i.invoice?.id ?? null, expenseId: i.expense?.id ?? null, amount: i.amount })) },
      withholdings: {
        create: withholdings.map((w) => ({
          taxType: w.taxType,
          rate: w.rate,
          amount: w.amount,
          certificateNumber: `2026-${String(++certificate).padStart(8, '0')}`,
        })),
      },
    },
    select: { id: true },
  });
  if (settled.length) {
    await db.paymentOrderInstallment.updateMany({
      where: { id: { in: settled.map((i) => i.id) } },
      data: { settledByPaymentOrderId: order.id, ...(status === 'CONFIRMED' ? { status: 'PAID' as const, paidAt: d(p.date) } : {}) },
    });
  }

  const credits: EntryLineInput[] = [];
  for (const x of payments) {
    const bankName = 'bank' in x ? x.bank : undefined;
    const cardRef = 'card' in x ? card(s, x.card) : undefined;
    const isOwnCheck = 'number' in x;
    const cardRow = cardRef ? await db.card.findUniqueOrThrow({ where: { id: cardRef.id }, select: { lastFour: true, partnerId: true, dueDay: true } }) : undefined;
    const payment = await db.paymentOrderPayment.create({
      data: {
        paymentOrderId: order.id,
        paymentMethod: x.method satisfies PaymentMethod,
        amount: x.amount,
        cashRegisterId: 'register' in x ? register(s, x.register).id : null,
        bankAccountId: bankName ? bank(s, bankName).id : null,
        checkNumber: isOwnCheck ? x.number : null,
        checkBankName: isOwnCheck ? x.bank : null,
        checkIssueDate: isOwnCheck ? d(p.date) : null,
        checkDueDate: isOwnCheck ? d(x.due) : null,
        checkDrawerName: isOwnCheck ? s.companyName : null,
        checkDrawerTaxId: isOwnCheck ? s.companyTaxId : null,
        endorsedCheckId: 'endorsedCheckId' in x ? x.endorsedCheckId : null,
        cardId: cardRef?.id ?? null,
        cardLast4: cardRow?.lastFour ?? null,
        installmentsCount: 'installments' in x ? x.installments : null,
        reference: x.method === 'TRANSFER' ? `TRF-${p.date.replace(/-/g, '')}-${String(number).padStart(3, '0')}` : null,
      },
      select: { id: true },
    });
    if (status !== 'CONFIRMED') continue;

    if (x.method === 'CASH') {
      s.cashEvents.push({ register: x.register, date: p.date, type: 'EXPENSE', amount: x.amount, description: `Pago de ${fullNumber}`, reference: fullNumber });
      credits.push({ account: register(s, x.register).accountCode, credit: x.amount, description: `Pago en efectivo - ${fullNumber}` });
    } else if (x.method === 'TRANSFER' || (x.method === 'DEBIT_CARD' && !cardRow?.partnerId)) {
      await bankMove(s, { bank: x.bank, type: 'WITHDRAWAL', amount: x.amount, date: p.date, description: `Pago de ${fullNumber}`, reference: fullNumber, paymentOrderId: order.id, reconciled: true });
      credits.push({ account: bank(s, x.bank).accountCode, credit: x.amount, description: `Pago bancario - ${fullNumber}` });
    } else if ('endorsedCheckId' in x) {
      await db.check.update({
        where: { id: x.endorsedCheckId },
        data: {
          status: 'ENDORSED',
          endorsedToName: sup?.name ?? 'Proveedor',
          endorsedToTaxId: sup?.taxId ?? null,
          endorsedAt: d(p.date),
          supplierId: sup?.id ?? null,
          paymentOrderPaymentId: payment.id,
        },
      });
      const ref = refs.receivedChecks.find((c) => c.id === x.endorsedCheckId);
      if (ref) ref.status = 'ENDORSED';
      credits.push({ account: '1.1.1.05', credit: x.amount, description: `Cheque de terceros endosado - ${fullNumber}` });
    } else if (isOwnCheck) {
      const isElectronic = x.method === 'ECHEQ';
      const check = await db.check.create({
        data: {
          companyId,
          type: 'OWN',
          status: 'DELIVERED',
          isElectronic,
          checkNumber: x.number,
          bankName: x.bank,
          amount: x.amount,
          issueDate: d(p.date),
          dueDate: d(x.due),
          drawerName: s.companyName,
          drawerTaxId: s.companyTaxId,
          payeeName: sup?.name ?? null,
          supplierId: sup?.id ?? null,
          bankAccountId: bank(s, x.bank).id,
          paymentOrderPaymentId: payment.id,
          createdBy: userId,
        },
        select: { id: true },
      });
      s.ownChecks[x.number] = { id: check.id, amount: x.amount, bank: x.bank, paymentOrderId: order.id };
      // Como la app: el asiento acredita el banco al emitir; el saldo bancario baja recién al debitarse
      credits.push({ account: bank(s, x.bank).accountCode, credit: x.amount, description: `Cheque propio N° ${x.number} - ${fullNumber}` });
    } else if (cardRef && cardRow) {
      const count = 'installments' in x ? x.installments : 1;
      await createCardInstallments(s, { orderId: order.id, fullNumber, date: p.date, amount: x.amount, count, cardId: cardRef.id, cardName: cardRef.name, partnerId: cardRow.partnerId, dueDay: cardRow.dueDay });
      credits.push({ account: cardRow.partnerId ? '2.1.4.01' : '2.1.1.02', credit: x.amount, description: `Pago con tarjeta ${cardRef.name} - ${fullNumber}` });
    }
  }
  if (status !== 'CONFIRMED') return;

  for (const { invoice, expense, amount } of items) {
    if (invoice) {
      invoice.paid = r2(invoice.paid + amount);
      await refreshInvoiceStatus(s, invoice);
    } else if (expense) {
      expense.paid = r2(expense.paid + amount);
      await db.expense.update({ where: { id: expense.id }, data: { status: pendingOf(expense) <= 0 ? 'PAID' : 'PARTIAL_PAID' } });
    }
  }
  for (const i of settled) {
    // La proyección de la cuota devuelta queda cumplida
    await confirmInstallmentProjection(s, i.paymentOrderId, i.number);
  }

  const journalEntryId = await postEntry({
    date: d(p.date),
    description: `Orden de pago ${fullNumber}`,
    lines: [
      {
        account: beneficiary ? '2.1.4.01' : '2.1.1.01',
        debit: total,
        description: `Orden de pago ${fullNumber}${sup ? ` - ${sup.name}` : beneficiary ? ` - Devolución a ${beneficiary.name}` : ''}`,
        supplierId: sup?.id,
      },
      ...credits,
      ...withholdings.map((w) => ({ account: w.accountCode, credit: w.amount, description: `Ret. ${w.taxType} emitida - ${fullNumber}` })),
    ],
  });
  await db.paymentOrder.update({ where: { id: order.id }, data: { journalEntryId } });
}

/** Cuotas mensuales al día de vencimiento de la tarjeta, con su proyección de egreso */
async function createCardInstallments(
  s: PurchasesState,
  c: { orderId: string; fullNumber: string; date: string; amount: number; count: number; cardId: string; cardName: string; partnerId: string | null; dueDay: number | null }
) {
  const { db, companyId, userId } = s.ctx;
  const cents = Math.round(c.amount * 100);
  const base = Math.floor(cents / c.count);
  for (let i = 1; i <= c.count; i++) {
    const amount = (base + (i <= cents - base * c.count ? 1 : 0)) / 100;
    const [y, m, day] = c.date.split('-').map(Number);
    const dueDate = new Date(Date.UTC(y, m - 1 + i, c.dueDay ?? day, 12));
    await db.paymentOrderInstallment.create({
      data: { companyId, paymentOrderId: c.orderId, cardId: c.cardId, partnerId: c.partnerId, number: i, dueDate, amount },
    });
    await db.cashflowProjection.create({
      data: {
        companyId,
        type: 'EXPENSE',
        category: 'OTHER',
        description: c.count > 1 ? `Cuota ${i}/${c.count} ${c.fullNumber} — ${c.cardName}` : `${c.fullNumber} — ${c.cardName}`,
        amount,
        date: dueDate,
        createdBy: userId,
      },
    });
  }
}

async function confirmInstallmentProjection(s: PurchasesState, paymentOrderId: string, number: number) {
  const { db, companyId } = s.ctx;
  const inst = await db.paymentOrderInstallment.findFirstOrThrow({
    where: { paymentOrderId, number },
    select: { amount: true, dueDate: true, paymentOrder: { select: { fullNumber: true } } },
  });
  await db.cashflowProjection.updateMany({
    where: { companyId, date: inst.dueDate, amount: inst.amount, description: { contains: inst.paymentOrder.fullNumber } },
    data: { status: 'CONFIRMED', confirmedAmount: inst.amount },
  });
}

/** Pago del resumen de una tarjeta de la empresa: debita el banco y cancela las cuotas vencidas */
export async function payCardStatement(s: PurchasesState, p: { card: string; bank: string; date: string }) {
  const { db, companyId } = s.ctx;
  const c = card(s, p.card);
  const due = await db.paymentOrderInstallment.findMany({
    where: { companyId, cardId: c.id, status: 'PENDING', dueDate: { lte: d(p.date) } },
    select: { id: true, amount: true, number: true, paymentOrderId: true },
  });
  if (!due.length) return;
  const amount = r2(due.reduce((a, i) => a + Number(i.amount), 0));
  await bankMove(s, { bank: p.bank, type: 'DEBIT', amount, date: p.date, description: `Pago resumen ${c.name}`, reference: `RES-${p.date.slice(0, 7)}`, counterpart: { account: '2.1.1.02' } });
  for (const i of due) {
    await db.paymentOrderInstallment.update({ where: { id: i.id }, data: { status: 'PAID', paidAt: d(p.date) } });
    await confirmInstallmentProjection(s, i.paymentOrderId, i.number);
  }
}

/** Débito de un cheque propio en el banco (el asiento ya lo hizo la orden de pago) */
export async function cashOwnCheck(s: PurchasesState, number: string, date: string) {
  const check = pick(s.ownChecks, number);
  const bankMovementId = await bankMove(s, {
    bank: check.bank,
    type: 'DEBIT',
    amount: check.amount,
    date,
    description: `Débito cheque propio N° ${number}`,
    reference: number,
    paymentOrderId: check.paymentOrderId,
  });
  await s.ctx.db.check.update({ where: { id: check.id }, data: { status: 'CASHED', bankMovementId, clearedAt: d(date) } });
}

// ---------------------------------------------------------------- Sesiones de caja

export interface CashStart {
  lastNumber: number;
  opening: number;
  /** Último día cubierto por sesiones ya cerradas (las de ventas), si hay */
  closedUntil: string | null;
}

/** Punto de partida de una caja: continúa las sesiones que haya dejado sales.ts */
export async function cashStart(s: PurchasesState, code: string, initial: number): Promise<CashStart> {
  const sessions = await s.ctx.db.cashRegisterSession.findMany({
    where: { cashRegisterId: register(s, code).id },
    orderBy: { sessionNumber: 'desc' },
    select: { sessionNumber: true, status: true, closedAt: true, openedAt: true, actualBalance: true, expectedBalance: true },
  });
  if (!sessions.length) return { lastNumber: 0, opening: initial, closedUntil: null };
  if (sessions.some((x) => x.status === 'OPEN')) throw new Error(`${code}: hay una sesión de caja abierta previa`);
  const last = sessions[0];
  const closedUntil = sessions.map((x) => (x.closedAt ?? x.openedAt).toISOString().slice(0, 10)).sort().at(-1) ?? null;
  return { lastNumber: last.sessionNumber, opening: Number(last.actualBalance ?? last.expectedBalance), closedUntil };
}

const nextDay = (iso: string) => new Date(d(iso).getTime() + 86_400_000).toISOString().slice(0, 10);

export interface CashWindow {
  from: string;
  /** Sin cierre: queda abierta */
  to?: string;
  /** Diferencia de arqueo (negativa = faltante) */
  difference?: number;
}

/** Vuelca los movimientos de caja en sesiones con apertura, cierre y arqueo encadenados */
export async function buildCashSessions(s: PurchasesState, code: string, start: CashStart, windows: CashWindow[]) {
  const { db, companyId, userId, postEntry } = s.ctx;
  const { id: cashRegisterId, accountCode } = register(s, code);
  const today = s.ctx.today.toISOString().slice(0, 10);
  const minFrom = start.closedUntil ? nextDay(start.closedUntil) : null;
  const usable = windows
    .map((w) => {
      const from = minFrom && w.from < minFrom ? minFrom : w.from;
      return { ...w, from: from > today ? today : from };
    })
    .filter((w) => !w.to || w.from <= w.to);
  const events = s.cashEvents.filter((e) => e.register === code).sort((a, b) => a.date.localeCompare(b.date));
  const orphan = events.find((e) => !usable.some((w) => e.date >= w.from && (!w.to || e.date <= w.to)));
  if (orphan) throw new Error(`${code}: movimiento del ${orphan.date} fuera de toda sesión`);

  let number = start.lastNumber;
  let opening = start.opening;
  for (const w of usable) {
    number++;
    const inWindow = events.filter((e) => e.date >= w.from && (!w.to || e.date <= w.to));
    let expected = opening;
    for (const e of inWindow) {
      expected = r2(expected + (e.type === 'INCOME' ? e.amount : -e.amount));
      if (expected < 0) throw new Error(`${code}: saldo negativo el ${e.date}`);
    }
    const difference = w.to ? (w.difference ?? 0) : null;
    const actual = difference === null ? null : r2(expected + difference);
    const openedAt = new Date(`${w.from}T11:00:00.000Z`);
    const closedAt = w.to ? new Date(`${w.to}T21:00:00.000Z`) : null;
    const base = { cashRegisterId, companyId, createdBy: userId };
    const session = await db.cashRegisterSession.create({
      data: {
        cashRegisterId,
        companyId,
        sessionNumber: number,
        openedAt,
        closedAt,
        status: w.to ? 'CLOSED' : 'OPEN',
        openingBalance: opening,
        expectedBalance: expected,
        actualBalance: actual,
        difference,
        openingNotes: 'Apertura con el saldo del arqueo anterior',
        closingNotes: w.to ? (difference ? `Arqueo con ${difference < 0 ? 'faltante' : 'sobrante'}` : 'Arqueo sin diferencias') : null,
        openedBy: userId,
        closedBy: w.to ? userId : null,
      },
      select: { id: true },
    });
    const movement = { ...base, sessionId: session.id };
    await db.cashMovement.create({
      data: { ...movement, type: 'OPENING', amount: opening, date: openedAt, description: `Apertura de sesión ${number}`, reference: `Sesión ${number}` },
    });
    for (const e of inWindow) {
      await db.cashMovement.create({
        data: { ...movement, type: e.type, amount: e.amount, date: d(e.date), description: e.description, reference: e.reference },
      });
    }
    if (w.to && closedAt && actual !== null) {
      await db.cashMovement.create({
        data: { ...movement, type: 'CLOSING', amount: actual, date: closedAt, description: `Cierre de sesión ${number}`, reference: `Sesión ${number}` },
      });
      if (difference) {
        const abs = Math.abs(difference);
        const label = difference > 0 ? 'sobrante' : 'faltante';
        await db.cashMovement.create({
          data: { ...movement, type: 'ADJUSTMENT', amount: abs, date: closedAt, description: `Ajuste por diferencia en cierre: ${label} de $${abs.toFixed(2)}`, reference: `Cierre sesión ${number}` },
        });
        const cc = costCenter(s, 'Administración');
        await postEntry({
          date: d(w.to),
          description: `Diferencia de arqueo ${code} - sesión ${number} (${label})`,
          lines: [
            { account: '5.2.01', costCenterId: cc, ...(difference < 0 ? { debit: abs } : { credit: abs }) },
            { account: accountCode, ...(difference < 0 ? { credit: abs } : { debit: abs }) },
          ],
        });
      }
      opening = actual;
    }
  }
}

// ---------------------------------------------------------------- Proyecciones

export interface ProjectionInput {
  type: ProjectionType;
  category: ProjectionCategory;
  description: string;
  amount: number;
  date: string;
  recurring?: boolean;
  notes?: string;
  links?: { invoice?: string; expense?: string; salesInvoiceId?: string; amount: number }[];
}

export async function createProjection(s: PurchasesState, p: ProjectionInput) {
  const { db, companyId, userId } = s.ctx;
  const confirmed = r2((p.links ?? []).reduce((a, l) => a + l.amount, 0));
  const status: ProjectionStatus = confirmed >= p.amount ? 'CONFIRMED' : confirmed > 0 ? 'PARTIAL' : 'PENDING';
  const projection = await db.cashflowProjection.create({
    data: {
      companyId,
      type: p.type,
      category: p.category,
      description: p.description,
      amount: p.amount,
      date: d(p.date),
      isRecurring: p.recurring ?? false,
      notes: p.notes ?? null,
      status,
      confirmedAmount: confirmed,
      createdBy: userId,
    },
    select: { id: true },
  });
  for (const l of p.links ?? []) {
    await db.projectionDocumentLink.create({
      data: {
        companyId,
        projectionId: projection.id,
        amount: l.amount,
        purchaseInvoiceId: l.invoice ? pick(s.invoices, l.invoice).id : null,
        expenseId: l.expense ? pick(s.expenses, l.expense).id : null,
        salesInvoiceId: l.salesInvoiceId ?? null,
        createdBy: userId,
      },
    });
  }
}
