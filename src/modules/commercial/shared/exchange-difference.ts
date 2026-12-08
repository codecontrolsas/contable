/**
 * Aritmética de facturas con moneda de referencia (ej. USD) y diferencia de cambio.
 *
 * La factura se emite en pesos al TC del día de emisión. El cliente paga al TC del día de pago.
 * La diferencia genera una Nota de Débito (a favor de la empresa) o de Crédito (a favor del cliente).
 * Ver docs/superpowers/specs/2026-12-08-facturacion-en-dolares-design.md
 */
import type { VoucherType } from '@/generated/prisma/enums';

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Importe en moneda extranjera → pesos */
export function toArs(foreign: number, rate: number): number {
  return roundMoney(foreign * rate);
}

/** Precio neto → precio con IVA incluido (Factura B) */
export function netToVatIncluded(net: number, vatRate: number): number {
  return roundMoney(net * (1 + vatRate / 100));
}

/**
 * Precio de un presupuesto (siempre neto) al pasarlo a una factura:
 * en Factura B el formulario espera el precio con IVA incluido.
 */
export function quoteLineToInvoicePrice(netPrice: number, vatRate: number, voucherType: string): number {
  return voucherType.includes('_B') ? netToVatIncluded(netPrice, vatRate) : netPrice;
}

/** Saldo pendiente de una factura expresado en la moneda de referencia */
export function pendingForeign(p: {
  total: number;
  pendingArs: number;
  foreignTotal: number;
  exchangeRate: number;
}): number {
  if (roundMoney(p.pendingArs) === roundMoney(p.total)) return p.foreignTotal;
  return roundMoney(p.pendingArs / p.exchangeRate);
}

/**
 * Cobro de una factura con moneda de referencia.
 * - `amount`: pesos imputados a la factura.
 * - `collected`: pesos que paga el cliente por esta factura.
 * - `difference`: collected − valor al TC de emisión (con signo).
 */
export function computeReceiptItemExchange(p: {
  foreignAmount: number;
  pendingForeign: number;
  pendingArs: number;
  issueRate: number;
  paymentRate: number;
}): { amount: number; collected: number; difference: number } {
  // Si se cancela todo el pendiente se usa el saldo exacto en pesos: no quedan centavos colgados
  const cancelsAll = roundMoney(p.foreignAmount) >= roundMoney(p.pendingForeign);
  const valueAtIssue = cancelsAll ? roundMoney(p.pendingArs) : toArs(p.foreignAmount, p.issueRate);
  // Se deriva del valor de emisión para que, con el mismo TC, la diferencia sea exactamente 0
  const collected = roundMoney((valueAtIssue * p.paymentRate) / p.issueRate);
  const difference = roundMoney(collected - valueAtIssue);

  return { amount: difference >= 0 ? valueAtIssue : collected, collected, difference };
}

/** Tipo de ND/NC para la diferencia (misma letra que la factura), o null si no hay diferencia */
export function differenceVoucherType(invoiceType: VoucherType, difference: number): VoucherType | null {
  if (roundMoney(difference) === 0) return null;
  const letter = invoiceType.slice(-1) as 'A' | 'B' | 'C';
  return (difference > 0 ? `NOTA_DEBITO_${letter}` : `NOTA_CREDITO_${letter}`) as VoucherType;
}

export interface DifferencePart {
  vatRate: number;
  net: number;
  vatAmount: number;
  total: number;
}

/**
 * Reparte la diferencia (importe con IVA, en valor absoluto) entre las alícuotas de la factura,
 * en proporción a su importe con IVA. La suma de `total` es exactamente `difference`.
 * Letra C: una sola parte sin IVA discriminado.
 */
export function splitDifferenceByVat(p: {
  difference: number;
  lines: Array<{ subtotal: number; vatRate: number }>;
  letter: 'A' | 'B' | 'C';
}): DifferencePart[] {
  const difference = roundMoney(Math.abs(p.difference));
  if (p.letter === 'C') return [{ vatRate: 0, net: difference, vatAmount: 0, total: difference }];

  const grossByRate = new Map<number, number>();
  for (const line of p.lines) {
    grossByRate.set(line.vatRate, (grossByRate.get(line.vatRate) ?? 0) + line.subtotal * (1 + line.vatRate / 100));
  }
  const rates = [...grossByRate.keys()];
  const totalGross = [...grossByRate.values()].reduce((sum, value) => sum + value, 0);

  let assigned = 0;
  return rates.map((vatRate, index) => {
    const isLast = index === rates.length - 1;
    const share = totalGross > 0 ? (grossByRate.get(vatRate) ?? 0) / totalGross : 1 / rates.length;
    const total = isLast ? roundMoney(difference - assigned) : roundMoney(difference * share);
    assigned = roundMoney(assigned + total);
    const net = roundMoney(total / (1 + vatRate / 100));
    return { vatRate, net, vatAmount: roundMoney(total - net), total };
  });
}

const formatNumber = (value: number) =>
  value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Leyenda para facturas con moneda de referencia (detalle y PDF), o null si es en pesos */
export function foreignReferenceLegend(invoice: {
  currency: string;
  foreignTotal: number | null;
  exchangeRate: number | null;
}): string | null {
  if (invoice.currency === 'ARS' || invoice.foreignTotal == null || invoice.exchangeRate == null) return null;
  return `Equivalente a ${invoice.currency} ${formatNumber(invoice.foreignTotal)} — TC $ ${formatNumber(invoice.exchangeRate)}`;
}

export interface ExchangeDocumentPlan {
  invoiceId: string;
  kind: 'ND' | 'NC';
  /** Importe con IVA, siempre positivo */
  amount: number;
}

/** Qué ND/NC generar al confirmar un recibo, según la diferencia de cambio de cada ítem */
export function planExchangeDocuments(
  items: Array<{ invoiceId: string; exchangeDifference: number | null }>,
): ExchangeDocumentPlan[] {
  return items.flatMap((item) => {
    const difference = roundMoney(item.exchangeDifference ?? 0);
    if (difference === 0) return [];
    return [{ invoiceId: item.invoiceId, kind: difference > 0 ? 'ND' : 'NC', amount: Math.abs(difference) }];
  });
}

/** Descripción de la línea de la ND/NC por diferencia de cambio */
export function exchangeDifferenceDescription(p: {
  invoiceNumber: string;
  currency: string;
  foreignAmount: number;
  issueRate: number;
  paymentRate: number;
}): string {
  return `Diferencia de cambio s/ ${p.invoiceNumber} — ${p.currency} ${formatNumber(p.foreignAmount)} — TC $ ${formatNumber(p.issueRate)} → $ ${formatNumber(p.paymentRate)}`;
}

/**
 * Precio a precargar al elegir un producto (los productos tienen precio en pesos).
 * En una factura en dólares se convierte al TC de emisión; sin TC se deja vacío.
 */
export function productPriceForInvoice(salePriceArs: number, currency: string, exchangeRate: number | null): string {
  if (currency === 'ARS') return String(salePriceArs);
  if (!exchangeRate || exchangeRate <= 0) return '';
  return String(roundMoney(salePriceArs / exchangeRate));
}

/** Una ND/NC por diferencia de cambio se anula solo anulando el recibo que la generó */
export function generatedDocumentCancelBlocker(generatedByReceipt: { fullNumber: string } | null): string | null {
  if (!generatedByReceipt) return null;
  return `Este comprobante lo generó el recibo ${generatedByReceipt.fullNumber} por diferencia de cambio. Para anularlo, anulá el recibo.`;
}
