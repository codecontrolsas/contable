/**
 * Pasar una línea pendiente de un presupuesto aceptado a una línea de factura.
 */
import type { Currency } from '@/generated/prisma/enums';
import { quoteLineToInvoicePrice } from '@/modules/commercial/shared/exchange-difference';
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
