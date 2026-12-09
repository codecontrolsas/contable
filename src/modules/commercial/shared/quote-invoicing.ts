/**
 * Reglas de facturación de presupuestos aceptados.
 * Las cantidades se comparan en milésimas para evitar ruido de coma flotante.
 */
import type { QuoteStatus } from '@/generated/prisma/enums';

export type QuoteLineBillingState = {
  billingMode: 'FIXED' | 'CONSUMPTION';
  quantity: number;
  invoicedQty: number;
};

const toThousandths = (value: number) => Math.round(value * 1000);

/** Pendiente de facturar de una línea. `null` = a consumo, sin tope. */
export function pendingToInvoice(line: QuoteLineBillingState): number | null {
  if (line.billingMode === 'CONSUMPTION') return null;
  return Math.max(0, toThousandths(line.quantity) - toThousandths(line.invoicedQty)) / 1000;
}

/** Un presupuesto con líneas a consumo nunca está facturado completo. */
export function isQuoteFullyInvoiced(lines: QuoteLineBillingState[]): boolean {
  return lines.every((line) => line.billingMode === 'FIXED' && pendingToInvoice(line) === 0);
}

export function nextQuoteStatusAfterInvoicing(
  current: QuoteStatus,
  closedManually: boolean,
  lines: QuoteLineBillingState[],
): QuoteStatus {
  const complete = isQuoteFullyInvoiced(lines);
  if (current === 'ACCEPTED' && complete) return 'COMPLETED';
  // Solo se reabre si se había completado por facturación (no si se finalizó a mano)
  if (current === 'COMPLETED' && !closedManually && !complete) return 'ACCEPTED';
  return current;
}

/**
 * Descuento en importe de una línea fija para lo que se factura ahora.
 * Se calcula sobre lo acumulado (incluido lo ya facturado) para que la suma de las facturas
 * dé exactamente el descuento total: 100 en 3 facturas → 33,33 + 33,34 + 33,33.
 */
export function prorateDiscountAmount(
  discountAmount: number | null,
  billedQty: number,
  soldQty: number,
  alreadyInvoicedQty = 0,
): number | null {
  if (discountAmount == null || discountAmount <= 0 || soldQty <= 0) return null;
  const cumulative = (qty: number) => Math.round(((discountAmount * Math.min(qty, soldQty)) / soldQty) * 100);
  return (cumulative(alreadyInvoicedQty + billedQty) - cumulative(alreadyInvoicedQty)) / 100;
}

/** Motivo por el que una línea de presupuesto no se puede facturar en esta factura, o `null`. */
export function quoteLineInvoiceError(
  input: {
    quote: {
      companyId: string;
      contractorId: string | null;
      status: QuoteStatus;
      number: string;
      currency: string;
    };
    line: QuoteLineBillingState & { productId: string };
    requestedQty: number;
    /** Producto de la línea de factura */
    productId: string;
  },
  ctx: { companyId: string; customerId: string; currency: string },
): string | null {
  const { quote, line, requestedQty } = input;
  // Otra empresa: igual que si no existiera (no se muestra el número ajeno)
  if (quote.companyId !== ctx.companyId) return 'Línea de presupuesto no encontrada';
  if (quote.contractorId !== ctx.customerId) {
    return `La línea del presupuesto ${quote.number} no corresponde a este cliente`;
  }
  if (quote.status !== 'ACCEPTED') {
    return `El presupuesto ${quote.number} no está aceptado: quitá esa línea o reabrí el presupuesto con una nueva versión`;
  }
  if (input.productId !== line.productId) {
    return `El producto de la línea no coincide con el del presupuesto ${quote.number}`;
  }
  if (quote.currency !== ctx.currency) {
    return `La factura no está en la moneda del presupuesto ${quote.number}`;
  }
  const pending = pendingToInvoice(line);
  if (pending != null && toThousandths(requestedQty) > toThousandths(pending)) {
    return `La cantidad supera lo pendiente del presupuesto ${quote.number} (${pending.toLocaleString('es-AR', { maximumFractionDigits: 3 })})`;
  }
  return null;
}

/**
 * Control posterior al conteo (con la fila ya bloqueada por el UPDATE): detecta confirmaciones o
 * anulaciones concurrentes que dejaron lo facturado por encima de lo vendido o en negativo.
 */
export function invoicedQtyCountError(line: QuoteLineBillingState & { quoteNumber: string }): string | null {
  if (toThousandths(line.invoicedQty) < 0) {
    return `Lo facturado del presupuesto ${line.quoteNumber} no puede quedar negativo`;
  }
  if (line.billingMode === 'FIXED' && toThousandths(line.invoicedQty) > toThousandths(line.quantity)) {
    return `La cantidad supera lo pendiente del presupuesto ${line.quoteNumber}`;
  }
  return null;
}

/**
 * Un borrador guardado antes de una versión nueva de su presupuesto tiene precios viejos:
 * hay que revisarlo y guardarlo de nuevo antes de confirmar.
 */
export function staleDraftError(
  draftSavedAt: Date,
  versions: Array<{ quoteNumber: string; createdAt: Date }>,
): string | null {
  const newer = versions.find((v) => v.createdAt.getTime() > draftSavedAt.getTime());
  if (!newer) return null;
  return `El presupuesto ${newer.quoteNumber} tiene una versión nueva desde que se guardó este borrador: revisá los precios y guardá el borrador antes de confirmar`;
}
