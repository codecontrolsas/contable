/**
 * Documentos de compra: órdenes de compra, recepciones, facturas, notas de crédito y gastos.
 */
import type { PerceptionType, PurchaseOrderStatus, VoucherType } from '../../src/generated/prisma/enums';
import { d, type EntryLineInput, r2 } from './context';
import { costCenter, type InvoiceRec, type OrderRec, pendingOf, pick, product, type PurchasesState, supplier, warehouse } from './purchases-lib';

const pad = (prefix: string, n: number) => `${prefix}-${String(n).padStart(5, '0')}`;

// ---------------------------------------------------------------- Órdenes de compra

export interface OrderInput {
  supplier: string;
  date: string;
  delivery?: string;
  lines: [code: string, qty: number][];
  status: PurchaseOrderStatus;
  /** Vencimientos de las cuotas (partes iguales) */
  installments?: string[];
  conditions?: string;
  notes?: string;
}

export async function createOrder(s: PurchasesState, key: string, o: OrderInput) {
  const { db, companyId, userId } = s.ctx;
  const number = ++s.counters.order;
  const sup = supplier(s, o.supplier);
  const lines = o.lines.map(([code, qty]) => {
    const p = product(s, code);
    const subtotal = r2(qty * p.costPrice);
    const vatAmount = r2((subtotal * p.vatRate) / 100);
    return { productId: p.id, description: p.name, quantity: qty, unitCost: p.costPrice, vatRate: p.vatRate, vatAmount, subtotal, total: r2(subtotal + vatAmount) };
  });
  const subtotal = r2(lines.reduce((a, l) => a + l.subtotal, 0));
  const vatAmount = r2(lines.reduce((a, l) => a + l.vatAmount, 0));
  const total = r2(subtotal + vatAmount);
  const approved = !['DRAFT', 'PENDING_APPROVAL'].includes(o.status);
  const due = o.installments ?? [];
  // La última cuota absorbe el redondeo
  const share = due.length ? Math.floor((total / due.length) * 100) / 100 : 0;
  const created = await db.purchaseOrder.create({
    data: {
      companyId,
      supplierId: sup.id,
      number,
      fullNumber: pad('OC', number),
      issueDate: d(o.date),
      expectedDeliveryDate: o.delivery ? d(o.delivery) : null,
      paymentConditions: o.conditions ?? `Cuenta corriente ${sup.paymentTermDays} días`,
      deliveryAddress: 'Depósito Central - Avellaneda',
      notes: o.notes ?? null,
      subtotal,
      vatAmount,
      total,
      status: o.status,
      approvedBy: approved ? userId : null,
      approvedAt: approved ? d(o.date) : null,
      createdBy: userId,
      lines: { create: lines },
    },
    select: { id: true, lines: { select: { id: true, productId: true } } },
  });
  const installments: OrderRec['installments'] = [];
  for (const [i, dueDate] of due.entries()) {
    const amount = i === due.length - 1 ? r2(total - share * (due.length - 1)) : share;
    const inst = await db.purchaseOrderInstallment.create({
      data: { companyId, orderId: created.id, number: i + 1, dueDate: d(dueDate), amount },
      select: { id: true, number: true },
    });
    installments.push(inst);
  }
  s.orders[key] = {
    id: created.id,
    supplierId: sup.id,
    installments,
    lines: o.lines.map(([code, qty]) => {
      const line = created.lines.find((l) => l.productId === product(s, code).id);
      if (!line) throw new Error(`Línea ${code} no creada en ${key}`);
      return { id: line.id, code, qty, received: 0, invoiced: 0 };
    }),
  };
}

const orderLine = (order: OrderRec, code: string) => {
  const line = order.lines.find((l) => l.code === code);
  if (!line) throw new Error(`La OC no tiene el producto ${code}`);
  return line;
};

// ---------------------------------------------------------------- Stock y recepciones

interface StockMove {
  warehouseId: string;
  productId: string;
  /** Efecto sobre el stock */
  delta: number;
  /** Cantidad con signo que guarda el movimiento */
  quantity: number;
  type: 'PURCHASE' | 'RETURN' | 'ADJUSTMENT';
  referenceType: string;
  referenceId: string;
  notes: string;
  date: string;
}

async function moveStock(s: PurchasesState, { delta, date, ...movement }: StockMove) {
  const { db, companyId, userId } = s.ctx;
  const { warehouseId, productId } = movement;
  await db.stockMovement.create({ data: { ...movement, companyId, date: d(date), createdBy: userId } });
  await db.warehouseStock.upsert({
    where: { warehouseId_productId: { warehouseId, productId } },
    create: { warehouseId, productId, quantity: delta, availableQty: delta },
    update: { quantity: { increment: delta }, availableQty: { increment: delta } },
  });
}

export interface ReceivingInput {
  date: string;
  /** Origen: OC, factura o suelto (con proveedor) */
  order?: string;
  invoice?: string;
  supplier?: string;
  warehouse?: string;
  lines: [code: string, qty: number, notes?: string][];
  status?: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  /** Fecha de anulación (status CANCELLED) */
  cancelledOn?: string;
  notes?: string;
}

export async function createReceiving(s: PurchasesState, r: ReceivingInput) {
  const { db, companyId, userId } = s.ctx;
  const number = ++s.counters.receiving;
  const fullNumber = pad('RR', number);
  const order = r.order ? pick(s.orders, r.order) : undefined;
  const invoice = r.invoice ? pick(s.invoices, r.invoice) : undefined;
  const supplierId = order?.supplierId ?? invoice?.supplierId ?? supplier(s, r.supplier ?? '').id;
  const warehouseId = warehouse(s, r.warehouse ?? 'DEP-01').id;
  const status = r.status ?? 'CONFIRMED';
  const note = await db.receivingNote.create({
    data: {
      companyId,
      supplierId,
      warehouseId,
      number,
      fullNumber,
      purchaseOrderId: order?.id ?? null,
      purchaseInvoiceId: invoice?.id ?? null,
      receptionDate: d(r.date),
      notes: r.notes ?? null,
      status,
      createdBy: userId,
      lines: {
        create: r.lines.map(([code, qty, notes]) => ({
          productId: product(s, code).id,
          description: product(s, code).name,
          quantity: qty,
          purchaseOrderLineId: order ? orderLine(order, code).id : null,
          notes: notes ?? null,
        })),
      },
    },
    select: { id: true },
  });
  if (status === 'DRAFT') return;

  for (const [code, qty] of r.lines) {
    const p = product(s, code);
    const base = { warehouseId, productId: p.id, referenceId: note.id };
    await moveStock(s, { ...base, type: 'PURCHASE', delta: qty, quantity: qty, referenceType: 'receiving_note', notes: `Recepción ${fullNumber} - ${p.name}`, date: r.date });
    if (status === 'CANCELLED') {
      const notes = `Anulación ${fullNumber} - ${p.name}`;
      await moveStock(s, { ...base, type: 'ADJUSTMENT', delta: -qty, quantity: -qty, referenceType: 'receiving_note_cancellation', notes, date: r.cancelledOn ?? r.date });
    } else if (order) {
      const line = orderLine(order, code);
      line.received += qty;
      await db.purchaseOrderLine.update({ where: { id: line.id }, data: { receivedQty: line.received } });
    }
  }
  if (order && status === 'CONFIRMED') {
    const complete = order.lines.every((l) => l.received >= l.qty);
    await db.purchaseOrder.update({ where: { id: order.id }, data: { status: complete ? 'COMPLETED' : 'PARTIALLY_RECEIVED' } });
  }
}

// ---------------------------------------------------------------- Facturas y notas de crédito

export interface InvoiceLineInput {
  /** Código de producto; sin él es un concepto no inventariable */
  code?: string;
  description?: string;
  qty: number;
  cost?: number;
  vatRate?: number;
}

export interface InvoiceInput {
  supplier: string;
  type: VoucherType;
  number: string;
  date: string;
  due?: string;
  lines: InvoiceLineInput[];
  perceptions?: { type: PerceptionType; jurisdiction?: string; rate: number }[];
  order?: string;
  /** Cuota de la OC que se factura */
  installment?: number;
  original?: string;
  status?: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  notes?: string;
}

export async function createInvoice(s: PurchasesState, key: string, f: InvoiceInput) {
  const { db, companyId, userId, postEntry } = s.ctx;
  const sup = supplier(s, f.supplier);
  const order = f.order ? pick(s.orders, f.order) : undefined;
  const isNC = f.type.startsWith('NOTA_CREDITO');
  const isND = f.type.startsWith('NOTA_DEBITO');
  const status = f.status ?? 'CONFIRMED';

  const lines = f.lines.map((l) => {
    const p = l.code ? product(s, l.code) : undefined;
    const unitCost = l.cost ?? p?.costPrice ?? 0;
    const vatRate = l.vatRate ?? p?.vatRate ?? 21;
    const subtotal = r2(l.qty * unitCost);
    const vatAmount = r2((subtotal * vatRate) / 100);
    return {
      productId: p?.id ?? null,
      description: l.description ?? p?.name ?? 'Concepto',
      quantity: l.qty,
      unitCost,
      vatRate,
      vatAmount,
      subtotal,
      total: r2(subtotal + vatAmount),
      purchaseOrderLineId: order && l.code ? orderLine(order, l.code).id : null,
    };
  });
  const subtotal = r2(lines.reduce((a, l) => a + l.subtotal, 0));
  const vatAmount = r2(lines.reduce((a, l) => a + l.vatAmount, 0));
  const perceptions = (f.perceptions ?? []).map((p) => ({
    type: p.type,
    jurisdiction: p.jurisdiction ?? null,
    rate: p.rate,
    baseAmount: subtotal,
    amount: r2((subtotal * p.rate) / 100),
  }));
  const otherTaxes = r2(perceptions.reduce((a, p) => a + p.amount, 0));
  const total = r2(subtotal + vatAmount + otherTaxes);
  const [pointOfSale, number] = f.number.split('-');

  let journalEntryId: string | null = null;
  if (status === 'CONFIRMED') {
    // Mismo esquema que createJournalEntryForPurchaseInvoice(): en NC se invierte
    const side = (amount: number, debit: boolean) => (debit !== isNC ? { debit: amount } : { credit: amount });
    const label = isNC ? 'Nota de crédito de compra' : 'Factura de compra';
    const entryLines: EntryLineInput[] = [{ account: '5.1.02', description: `Compras - ${f.number}`, ...side(subtotal, true) }];
    for (const rate of new Set(lines.map((l) => l.vatRate))) {
      const vat = r2(lines.filter((l) => l.vatRate === rate).reduce((a, l) => a + l.vatAmount, 0));
      if (vat > 0) entryLines.push({ account: '1.1.3.01', description: `IVA CF ${rate}% - ${f.number}`, ...side(vat, true) });
    }
    for (const p of perceptions) {
      const description = `Perc. ${p.type}${p.jurisdiction ? ` ${p.jurisdiction}` : ''} - ${f.number}`;
      entryLines.push({ account: p.type === 'IVA' ? '1.1.3.06' : '1.1.3.07', description, ...side(p.amount, true) });
    }
    entryLines.push({ account: '2.1.1.01', description: `${label} ${f.number} - ${sup.name}`, supplierId: sup.id, ...side(total, false) });
    journalEntryId = await postEntry({ date: d(f.date), description: `${label} ${f.number}`, lines: entryLines });
  }

  const created = await db.purchaseInvoice.create({
    data: {
      companyId,
      supplierId: sup.id,
      voucherType: f.type,
      pointOfSale,
      number,
      fullNumber: f.number,
      issueDate: d(f.date),
      dueDate: f.due ? d(f.due) : null,
      cae: status === 'DRAFT' ? null : `76${f.date.replace(/-/g, '')}${number.slice(-4)}`,
      validated: status !== 'DRAFT',
      subtotal,
      netTaxed: subtotal,
      vatAmount,
      otherTaxes,
      total,
      notes: f.notes ?? null,
      status,
      journalEntryId,
      originalInvoiceId: f.original ? pick(s.invoices, f.original).id : null,
      purchaseOrderId: order?.id ?? null,
      createdBy: userId,
      lines: { create: lines },
      perceptions: { create: perceptions },
    },
    select: { id: true },
  });
  const rec: InvoiceRec = { id: created.id, fullNumber: f.number, supplierId: sup.id, date: f.date, total, paid: 0, credited: 0, isCreditNote: isNC, status };
  s.invoices[key] = rec;
  if (status !== 'CONFIRMED') return;

  if (order && !isNC && !isND) {
    for (const l of f.lines) {
      if (!l.code) continue;
      const line = orderLine(order, l.code);
      line.invoiced += l.qty;
      await db.purchaseOrderLine.update({ where: { id: line.id }, data: { invoicedQty: line.invoiced } });
    }
    const full = order.lines.every((l) => l.invoiced >= l.qty);
    await db.purchaseOrder.update({ where: { id: order.id }, data: { invoicingStatus: full ? 'FULLY_INVOICED' : 'PARTIALLY_INVOICED' } });
    const installment = order.installments.find((i) => i.number === f.installment);
    if (installment) {
      rec.installmentId = installment.id;
      await db.purchaseOrderInstallment.update({ where: { id: installment.id }, data: { purchaseInvoiceId: rec.id, status: 'INVOICED' } });
    }
  }
  if (isNC) {
    // Devolución al proveedor: baja stock del depósito principal
    for (const l of f.lines) {
      if (!l.code) continue;
      const p = product(s, l.code);
      const base = { warehouseId: warehouse(s, 'DEP-01').id, productId: p.id, referenceType: 'purchase_invoice', referenceId: rec.id };
      await moveStock(s, { ...base, type: 'RETURN', delta: -l.qty, quantity: -l.qty, notes: `NC Compra ${f.number} - ${p.name}`, date: f.date });
    }
    await applyCreditNote(s, rec, f.original ? pick(s.invoices, f.original) : undefined);
  }
}

/** Compensa la NC contra la factura original o, sin ella, contra las pendientes más viejas (FIFO) */
async function applyCreditNote(s: PurchasesState, note: InvoiceRec, original?: InvoiceRec) {
  const { db, companyId } = s.ctx;
  const candidates = original
    ? [original]
    : Object.values(s.invoices)
        .filter((i) => i.supplierId === note.supplierId && !i.isCreditNote && ['CONFIRMED', 'PARTIAL_PAID'].includes(i.status))
        .sort((a, b) => a.date.localeCompare(b.date));
  let remaining = note.total;
  for (const invoice of candidates) {
    const amount = r2(Math.min(remaining, pendingOf(invoice)));
    if (amount <= 0) continue;
    await db.purchaseCreditNoteApplication.create({
      data: { companyId, creditNoteId: note.id, invoiceId: invoice.id, amount, appliedAt: d(note.date) },
    });
    invoice.credited = r2(invoice.credited + amount);
    remaining = r2(remaining - amount);
    await refreshInvoiceStatus(s, invoice);
  }
  if (remaining === note.total) return;
  note.status = remaining === 0 ? 'PAID' : 'PARTIAL_PAID';
  await db.purchaseInvoice.update({ where: { id: note.id }, data: { status: note.status } });
}

export async function refreshInvoiceStatus(s: PurchasesState, invoice: InvoiceRec) {
  invoice.status = pendingOf(invoice) <= 0 ? 'PAID' : 'PARTIAL_PAID';
  await s.ctx.db.purchaseInvoice.update({ where: { id: invoice.id }, data: { status: invoice.status } });
  if (invoice.installmentId && invoice.status === 'PAID') {
    await s.ctx.db.purchaseOrderInstallment.update({ where: { id: invoice.installmentId }, data: { status: 'PAID' } });
  }
}

// ---------------------------------------------------------------- Gastos

export interface ExpenseInput {
  category: string;
  supplier?: string;
  description: string;
  amount: number;
  date: string;
  due?: string;
  costCenter: string;
  status?: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  notes?: string;
}

export async function createExpense(s: PurchasesState, key: string, e: ExpenseInput) {
  const { db, companyId, userId, refs, postEntry } = s.ctx;
  const number = ++s.counters.expense;
  const fullNumber = pad('GTO', number);
  const category = refs.expenseCategories.find((c) => c.name === e.category);
  if (!category) throw new Error(`Categoría de gasto ${e.category} inexistente`);
  const sup = e.supplier ? supplier(s, e.supplier) : undefined;
  const status = e.status ?? 'CONFIRMED';
  const label = `Gasto ${fullNumber} - ${e.description}`;
  // El gasto no guarda centro de costo: se imputa en la línea del asiento
  const journalEntryId =
    status === 'CONFIRMED'
      ? await postEntry({
          date: d(e.date),
          description: label,
          lines: [
            { account: '5.2.01', debit: e.amount, description: label, costCenterId: costCenter(s, e.costCenter) },
            { account: '2.1.1.01', credit: e.amount, description: `Gasto ${fullNumber}${sup ? ` - ${sup.name}` : ''}`, supplierId: sup?.id },
          ],
        })
      : null;
  const created = await db.expense.create({
    data: {
      companyId,
      number,
      fullNumber,
      description: e.description,
      amount: e.amount,
      date: d(e.date),
      dueDate: e.due ? d(e.due) : null,
      status,
      notes: e.notes ?? null,
      categoryId: category.id,
      supplierId: sup?.id ?? null,
      journalEntryId,
      createdBy: userId,
    },
    select: { id: true },
  });
  s.expenses[key] = { id: created.id, fullNumber, supplierId: sup?.id ?? null, total: e.amount, paid: 0 };
}
