/**
 * Pasar una línea pendiente de un presupuesto aceptado a una línea de factura.
 */
import type { Currency } from '@/generated/prisma/enums';
import { quoteLineToInvoicePrice, roundMoney } from '@/modules/commercial/shared/exchange-difference';
import { prorateDiscountAmount } from '@/modules/commercial/shared/quote-invoicing';

export type PendingQuoteLine = {
  quoteLineId: string;
  quoteId: string;
  quoteNumber: string;
  quoteVersion: number;
  currency: Currency;
  hasGlobalDiscount: boolean;
  productId: string;
  description: string;
  billingMode: 'FIXED' | 'CONSUMPTION';
  quantity: number;
  invoicedQty: number;
  /** `null` = a consumo, sin tope */
  pending: number | null;
  unitPrice: number;
  vatRate: number;
  discountPercent: number | null;
  discountAmount: number | null;
};

export type InvoiceLineFromQuote = {
  quoteLineId: string;
  productId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  vatRate: string;
  discountPercent: string;
  discountAmount: string;
};

const INVOICE_CURRENCY_LABELS: Record<'ARS' | 'USD', string> = { ARS: 'Pesos', USD: 'Dólares' };

export function pendingLineToInvoiceLine(line: PendingQuoteLine, voucherType: string): InvoiceLineFromQuote {
  const quantity = line.pending ?? 0;
  const discountAmount =
    line.billingMode === 'FIXED'
      ? prorateDiscountAmount(line.discountAmount, quantity, line.quantity, line.invoicedQty)
      : null;

  return {
    quoteLineId: line.quoteLineId,
    productId: line.productId,
    description: line.description,
    // A consumo se carga lo consumido en el período
    quantity: line.pending != null ? String(line.pending) : '',
    unitPrice: String(quoteLineToInvoicePrice(line.unitPrice, line.vatRate, voucherType)),
    vatRate: String(line.vatRate),
    discountPercent: line.discountPercent ? String(line.discountPercent) : '',
    discountAmount: discountAmount != null ? String(discountAmount) : '',
  };
}

/** Motivo por el que la línea no se puede agregar a la factura, o `null`. */
export function pendingLineBlocker(
  line: PendingQuoteLine,
  invoice: { currency: 'ARS' | 'USD'; hasLines: boolean; quoteLineIds: string[] },
): string | null {
  if (line.currency !== 'ARS' && line.currency !== 'USD') return 'Moneda no admitida';
  if (invoice.quoteLineIds.includes(line.quoteLineId)) return 'Ya está en la factura';
  if (invoice.hasLines && invoice.currency !== line.currency) {
    return `La factura está en ${INVOICE_CURRENCY_LABELS[invoice.currency]}`;
  }
  return null;
}

/** Precio neto de cada línea de presupuesto de la factura y el precio que se le aplicó, por `quoteLineId`. */
export type QuotePriceMemo = Record<string, { net: number; vatRate: number; applied: string }>;

type FormLineRef = { quoteLineId?: string | null; unitPrice?: string; vatRate?: string };

/**
 * Al editar un borrador: recupera el neto de cada línea de presupuesto desde el precio cargado
 * (en Factura B está con IVA incluido).
 */
export function quotePriceMemoFromLines(lines: FormLineRef[], voucherType: string): QuotePriceMemo {
  const memo: QuotePriceMemo = {};
  for (const line of lines) {
    if (!line.quoteLineId) continue;
    const price = parseFloat(line.unitPrice ?? '');
    const vatRate = parseFloat(line.vatRate ?? '');
    if (!Number.isFinite(price) || !Number.isFinite(vatRate)) continue;
    const net = voucherType.includes('_B') ? roundMoney(price / (1 + vatRate / 100)) : price;
    memo[line.quoteLineId] = { net, vatRate, applied: line.unitPrice ?? '' };
  }
  return memo;
}

/**
 * Al cambiar la letra (neto ↔ IVA incluido): nuevo precio de las líneas de presupuesto que el usuario
 * no modificó a mano. Se buscan por `quoteLineId`, no por posición de fila.
 */
export function repriceQuoteLines(
  lines: FormLineRef[],
  memo: QuotePriceMemo,
  voucherType: string,
): { updates: Array<{ index: number; unitPrice: string }>; memo: QuotePriceMemo } {
  const next: QuotePriceMemo = { ...memo };
  const updates: Array<{ index: number; unitPrice: string }> = [];
  lines.forEach((line, index) => {
    const known = line.quoteLineId ? next[line.quoteLineId] : undefined;
    if (!line.quoteLineId || !known || line.unitPrice !== known.applied) return;
    const unitPrice = String(quoteLineToInvoicePrice(known.net, known.vatRate, voucherType));
    next[line.quoteLineId] = { ...known, applied: unitPrice };
    // '677.60' y '677.6' son el mismo precio: no se toca la fila
    if (parseFloat(unitPrice) !== parseFloat(line.unitPrice ?? '')) updates.push({ index, unitPrice });
  });
  return { updates, memo: next };
}
