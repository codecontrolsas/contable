/**
 * Ventas (demo): presupuestos, remitos y facturas / notas de crédito y débito,
 * con las mismas reglas que las server actions de la app.
 */
import { nextQuoteStatusAfterInvoicing } from '../../src/modules/commercial/shared/quote-invoicing';
import { quoteLineToInvoicePrice } from '../../src/modules/commercial/shared/exchange-difference';
import { computeQuoteAmounts } from '../../src/modules/commercial/features/quotes/shared/quote-calculations';
import {
  applyAmendment,
  type QuoteVersionSnapshotLine,
  type VersionLineChange,
} from '../../src/modules/commercial/features/quotes/shared/quote-versions';
import { computeInvoiceAmounts } from '../../src/modules/commercial/features/sales/features/invoices/shared/invoice-calculations';
import type { EntryLineInput } from './context';
import { d, r2 } from './context';
import {
  type Customer,
  type InvoiceRef,
  type QuoteLineRef,
  type QuoteRef,
  PADRON_BA,
  PADRON_FROM,
  type SalesSeed,
} from './sales-common';

// ---------- Presupuestos ----------

interface QuoteInput {
  date: string;
  expires?: string;
  customer?: Customer;
  leadId?: string;
  status: QuoteRef['status'];
  currency?: 'ARS' | 'USD';
  globalDiscountPercent?: number;
  notes?: string;
  conditions?: string;
  lines: { code: string; qty?: number; price?: number; discountPercent?: number }[];
}

/** Las líneas sin cantidad son a consumo */
export async function createQuote(s: SalesSeed, q: QuoteInput): Promise<QuoteRef> {
  const { db, companyId, userId } = s.ctx;
  const lines = q.lines.map((l) => {
    const product = s.product(l.code);
    return {
      product,
      billingMode: l.qty === undefined ? ('CONSUMPTION' as const) : ('FIXED' as const),
      quantity: l.qty ?? 0,
      unitPrice: l.price ?? s.listPrice(q.customer ?? null, product),
      vatRate: product.vatRate,
      discountPercent: l.discountPercent ?? null,
      discountAmount: null,
    };
  });
  const globalDiscountPercent = q.globalDiscountPercent ?? null;
  const amounts = computeQuoteAmounts({ lines, globalDiscountPercent, globalDiscountAmount: null });
  const number = `P-${String(s.next('quote')).padStart(4, '0')}`;

  const quote = await db.quote.create({
    data: {
      companyId,
      number,
      contractorId: q.customer?.id ?? null,
      leadId: q.leadId ?? null,
      issueDate: d(q.date),
      expirationDate: q.expires ? d(q.expires) : null,
      status: q.status,
      currency: q.currency ?? 'ARS',
      subtotal: amounts.subtotal,
      vatAmount: amounts.vatAmount,
      total: amounts.total,
      globalDiscountPercent,
      totalBeforeDiscount: amounts.totalBeforeDiscount,
      discountTotal: amounts.discountTotal,
      notes: q.notes ?? null,
      conditions: q.conditions ?? null,
      createdBy: userId,
      createdAt: d(q.date),
    },
    select: { id: true },
  });

  const refs: QuoteLineRef[] = [];
  for (const [i, l] of lines.entries()) {
    const { product, ...data } = l;
    const created = await db.quoteLine.create({
      data: {
        ...data,
        quoteId: quote.id,
        productId: product.id,
        description: product.name,
        subtotal: amounts.lines[i].subtotal,
        vatAmount: amounts.lines[i].vatAmount,
        total: amounts.lines[i].total,
      },
      select: { id: true },
    });
    refs.push({
      id: created.id,
      product,
      billingMode: l.billingMode,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountPercent: l.discountPercent,
      invoicedQty: 0,
    });
  }
  return { id: quote.id, number, status: q.status, version: 1, lines: refs };
}

/** Nueva versión de un presupuesto aceptado: guarda la anterior como historial */
export async function amendQuote(
  s: SalesSeed,
  quote: QuoteRef,
  a: { date: string; reason: string; changes: { line: number; addQuantity?: number; newUnitPrice?: number }[] }
) {
  const { db, userId } = s.ctx;
  const current = await db.quote.findUniqueOrThrow({
    where: { id: quote.id },
    select: { subtotal: true, vatAmount: true, total: true, lines: true },
  });
  const before: QuoteVersionSnapshotLine[] = quote.lines.map((ref) => {
    const l = current.lines.find((x) => x.id === ref.id)!;
    return {
      id: l.id,
      productId: l.productId,
      description: l.description,
      billingMode: l.billingMode,
      quantity: Number(l.quantity),
      unitPrice: Number(l.unitPrice),
      vatRate: Number(l.vatRate),
      discountPercent: l.discountPercent === null ? null : Number(l.discountPercent),
      discountAmount: l.discountAmount === null ? null : Number(l.discountAmount),
      subtotal: Number(l.subtotal),
      vatAmount: Number(l.vatAmount),
      total: Number(l.total),
      invoicedQty: Number(l.invoicedQty),
    };
  });
  const changes: VersionLineChange[] = a.changes.map((c) => ({
    lineId: quote.lines[c.line].id,
    addQuantity: c.addQuantity ?? 0,
    newUnitPrice: c.newUnitPrice ?? null,
  }));
  const after = applyAmendment(before, changes);
  const amounts = computeQuoteAmounts({ lines: after, globalDiscountPercent: null, globalDiscountAmount: null });

  await db.quoteVersion.create({
    data: {
      quoteId: quote.id,
      version: quote.version,
      lines: before,
      subtotal: current.subtotal,
      vatAmount: current.vatAmount,
      total: current.total,
      reason: a.reason,
      createdBy: userId,
      createdAt: d(a.date),
    },
  });
  for (const [i, l] of after.entries()) {
    await db.quoteLine.update({
      where: { id: l.id },
      data: { quantity: l.quantity, unitPrice: l.unitPrice, subtotal: l.subtotal, vatAmount: l.vatAmount, total: l.total },
    });
    quote.lines[i].quantity = l.quantity;
    quote.lines[i].unitPrice = l.unitPrice;
  }
  quote.version += 1;
  quote.status = nextQuoteStatusAfterInvoicing('ACCEPTED', false, after);
  await db.quote.update({
    where: { id: quote.id },
    data: {
      version: quote.version,
      status: quote.status,
      subtotal: amounts.subtotal,
      vatAmount: amounts.vatAmount,
      total: amounts.total,
      totalBeforeDiscount: amounts.totalBeforeDiscount,
      discountTotal: amounts.discountTotal,
    },
  });
}

/** Finaliza a mano un presupuesto aceptado con pendientes */
export async function finalizeQuote(s: SalesSeed, quote: QuoteRef) {
  quote.status = 'COMPLETED';
  await s.ctx.db.quote.update({ where: { id: quote.id }, data: { status: 'COMPLETED', closedManually: true } });
}

// ---------- Remitos ----------

export async function createDeliveryNote(
  s: SalesSeed,
  n: {
    date: string;
    customer: Customer;
    warehouse: string;
    status: 'PENDING_DELIVERY' | 'ACCEPTED' | 'CANCELLED';
    /** Fecha de anulación (sólo CANCELLED) */
    cancelledOn?: string;
    notes?: string;
    quote?: QuoteRef;
    lines: { code: string; qty: number; notes?: string }[];
  }
) {
  const { db, companyId, userId } = s.ctx;
  const number = s.next('delivery-note');
  const fullNumber = `RE-${String(number).padStart(5, '0')}`;
  const note = await db.deliveryNote.create({
    data: {
      companyId,
      customerId: n.customer.id,
      warehouseId: s.warehouse(n.warehouse).id,
      number,
      fullNumber,
      deliveryDate: d(n.date),
      notes: n.notes ?? null,
      status: n.status,
      createdBy: userId,
      createdAt: d(n.date),
      lines: {
        create: n.lines.map((l) => {
          const p = s.product(l.code);
          return { productId: p.id, description: p.name, quantity: l.qty, notes: l.notes ?? null };
        }),
      },
    },
    select: { id: true },
  });
  for (const l of n.lines) {
    const product = s.product(l.code);
    await s.moveStock({
      warehouse: n.warehouse,
      product,
      type: 'SALE',
      quantity: -l.qty,
      date: d(n.date),
      notes: `Entrega ${fullNumber} - ${product.name}`,
      referenceType: 'delivery_note',
      referenceId: note.id,
    });
    if (n.status === 'CANCELLED') {
      await s.moveStock({
        warehouse: n.warehouse,
        product,
        type: 'RETURN',
        quantity: l.qty,
        date: d(n.cancelledOn ?? n.date),
        notes: `Anulación ${fullNumber} - ${product.name}`,
        referenceType: 'delivery_note_cancellation',
        referenceId: note.id,
      });
    }
    const quoteLine = n.quote?.lines.find((x) => x.product.code === l.code);
    if (quoteLine) {
      await db.quoteLine.update({ where: { id: quoteLine.id }, data: { deliveredQty: { increment: l.qty } } });
    }
  }
  return { id: note.id, fullNumber };
}

// ---------- Facturas, NC y ND ----------

interface InvoiceInput {
  date: string;
  customer: Customer;
  /** Punto de venta (1 por defecto) */
  pos?: number;
  kind?: 'FACTURA' | 'NOTA_CREDITO' | 'NOTA_DEBITO';
  status?: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  original?: InvoiceRef;
  /** Remito ya entregado que se factura (el stock salió con el remito) */
  deliveryNote?: { id: string; fullNumber: string };
  quote?: QuoteRef;
  /** Tipo de cambio: la factura toma USD como moneda de referencia */
  usdRate?: number;
  notes?: string;
  internalNotes?: string;
  lines: {
    code: string;
    qty: number;
    /** Precio neto; por defecto el de la lista del cliente o el del presupuesto */
    price?: number;
    discountPercent?: number;
    description?: string;
  }[];
}

const LABELS = { FACTURA: 'Factura de venta', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito' };

export async function createInvoice(s: SalesSeed, inv: InvoiceInput): Promise<InvoiceRef> {
  const { db, companyId, userId, refs } = s.ctx;
  const kind = inv.kind ?? 'FACTURA';
  const status = inv.status ?? 'CONFIRMED';
  const date = d(inv.date);
  // Emisor responsable inscripto: A a otro RI, B al resto (nunca C)
  const letter = inv.customer.taxCondition === 'RESPONSABLE_INSCRIPTO' ? 'A' : 'B';
  const voucherType = `${kind}_${letter}` as const;
  const pos = refs.salesPoints.find((p) => p.number === (inv.pos ?? 1))!;
  const number = s.next(`${pos.number}/${voucherType}`);
  const fullNumber = `${String(pos.number).padStart(4, '0')}-${String(number).padStart(8, '0')}`;

  const lines = inv.lines.map((l) => {
    const product = s.product(l.code);
    const quoteLine = inv.quote?.lines.find((x) => x.product.code === l.code);
    const net = l.price ?? quoteLine?.unitPrice ?? s.listPrice(inv.customer, product);
    return {
      product,
      quoteLine,
      description: l.description ?? product.name,
      quantity: l.qty,
      unitPrice: quoteLineToInvoicePrice(net, product.vatRate, voucherType),
      vatRate: product.vatRate,
      discountPercent: l.discountPercent ?? quoteLine?.discountPercent ?? null,
      discountAmount: null,
    };
  });
  const amounts = computeInvoiceAmounts({
    voucherType,
    currency: inv.usdRate ? 'USD' : 'ARS',
    exchangeRate: inv.usdRate ?? null,
    globalDiscountPercent: null,
    globalDiscountAmount: null,
    lines,
  });

  // Percepción IIBB según padrón; va en otherTaxes para que neto + IVA + otros = total
  const customerIdx = refs.customers.indexOf(inv.customer);
  const rate = date >= PADRON_FROM ? (PADRON_BA.find((p) => p.customer === customerIdx)?.perception ?? 0) : 0;
  const perception = r2((amounts.subtotal * rate) / 100);
  const total = r2(amounts.total + perception);

  const created = await db.salesInvoice.create({
    data: {
      companyId,
      customerId: inv.customer.id,
      pointOfSaleId: pos.id,
      voucherType,
      number,
      fullNumber,
      issueDate: date,
      dueDate: new Date(date.getTime() + inv.customer.paymentTermDays * 86_400_000),
      subtotal: amounts.subtotal,
      netTaxed: amounts.subtotal,
      vatAmount: amounts.vatAmount,
      otherTaxes: perception,
      total,
      totalBeforeDiscount: amounts.totalBeforeDiscount,
      discountTotal: amounts.discountTotal,
      currency: amounts.currency,
      exchangeRate: amounts.exchangeRate,
      foreignTotal: amounts.foreignTotal,
      notes: inv.notes ?? null,
      internalNotes: inv.internalNotes ?? null,
      status,
      originalInvoiceId: inv.original?.id ?? null,
      createdBy: userId,
      createdAt: date,
      perceptions:
        perception > 0
          ? { create: { type: 'IIBB', jurisdiction: 'Buenos Aires', rate, baseAmount: amounts.subtotal, amount: perception } }
          : undefined,
      lines: {
        create: lines.map((l, i) => ({
          productId: l.product.id,
          description: l.description,
          quantity: l.quantity,
          unitPrice: amounts.lines[i].unitPrice,
          discountPercent: l.discountPercent,
          vatRate: l.vatRate,
          vatAmount: amounts.lines[i].vatAmount,
          subtotal: amounts.lines[i].subtotal,
          total: amounts.lines[i].total,
          quoteLineId: l.quoteLine?.id ?? null,
        })),
      },
    },
    select: { id: true },
  });
  if (inv.deliveryNote) {
    await db.deliveryNote.update({
      where: { id: inv.deliveryNote.id },
      data: { status: 'INVOICED', salesInvoiceId: created.id },
    });
  }

  const ref: InvoiceRef = {
    id: created.id,
    fullNumber,
    customer: inv.customer,
    subtotal: amounts.subtotal,
    total,
    pending: kind === 'NOTA_CREDITO' ? 0 : total,
  };
  if (status !== 'CONFIRMED') return ref;

  // Lo facturado se cuenta en el presupuesto y puede completarlo
  if (inv.quote) {
    for (const l of lines) {
      if (!l.quoteLine) continue;
      l.quoteLine.invoicedQty += l.quantity;
      await db.quoteLine.update({ where: { id: l.quoteLine.id }, data: { invoicedQty: l.quoteLine.invoicedQty } });
    }
    inv.quote.status = nextQuoteStatusAfterInvoicing(inv.quote.status, false, inv.quote.lines);
    await db.quote.update({ where: { id: inv.quote.id }, data: { status: inv.quote.status } });
  }

  // Stock: la factura descuenta y la NC devuelve en el depósito principal; la ND no mueve
  if (kind !== 'NOTA_DEBITO' && !inv.deliveryNote) {
    const isNC = kind === 'NOTA_CREDITO';
    for (const l of lines) {
      await s.moveStock({
        warehouse: 'DEP-01',
        product: l.product,
        type: isNC ? 'RETURN' : 'SALE',
        quantity: isNC ? l.quantity : -l.quantity,
        date,
        notes: `${isNC ? 'NC Venta' : 'Factura'} ${fullNumber}`,
        referenceType: 'sales_invoice',
        referenceId: created.id,
      });
    }
  }

  // Asiento: Deudores / Ventas + IVA por alícuota + percepciones (invertido en NC).
  // La app no contabiliza el CMV al facturar.
  const sign = kind === 'NOTA_CREDITO' ? -1 : 1;
  const side = (amount: number): Pick<EntryLineInput, 'debit' | 'credit'> =>
    amount * sign >= 0 ? { debit: Math.abs(amount) } : { credit: Math.abs(amount) };
  const vatByRate = new Map<number, number>();
  for (const [i, l] of lines.entries()) {
    vatByRate.set(l.vatRate, r2((vatByRate.get(l.vatRate) ?? 0) + amounts.lines[i].vatAmount));
  }
  const journalEntryId = await s.ctx.postEntry({
    date,
    description: `${LABELS[kind]} ${fullNumber}`,
    lines: [
      {
        account: '1.1.2.01',
        ...side(total),
        description: `${LABELS[kind]} ${fullNumber} - ${inv.customer.name}`,
        customerId: inv.customer.id,
      },
      { account: '4.1.01', ...side(-amounts.subtotal), description: `Ventas - ${fullNumber}` },
      ...[...vatByRate].map(([vatRate, vat]) => ({
        account: '2.1.2.01',
        ...side(-vat),
        description: `IVA DF ${vatRate}% - ${fullNumber}`,
      })),
      { account: '2.1.2.08', ...side(-perception), description: `Perc. IIBB Buenos Aires - ${fullNumber}` },
    ],
  });
  await db.salesInvoice.update({ where: { id: created.id }, data: { journalEntryId } });

  // NC: se compensa sola contra la factura original si tiene saldo
  if (kind === 'NOTA_CREDITO' && inv.original && inv.original.pending > 0) {
    const amount = Math.min(total, inv.original.pending);
    await db.salesCreditNoteApplication.create({
      data: { companyId, creditNoteId: created.id, invoiceId: inv.original.id, amount, appliedAt: date },
    });
    inv.original.pending = r2(inv.original.pending - amount);
    await updateInvoiceStatus(s, inv.original);
    await db.salesInvoice.update({
      where: { id: created.id },
      data: { status: amount === total ? 'PAID' : 'PARTIAL_PAID' },
    });
  }
  return ref;
}

export async function updateInvoiceStatus(s: SalesSeed, inv: InvoiceRef) {
  const status = inv.pending <= 0 ? 'PAID' : inv.pending < inv.total ? 'PARTIAL_PAID' : 'CONFIRMED';
  await s.ctx.db.salesInvoice.update({ where: { id: inv.id }, data: { status } });
}
