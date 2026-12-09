/**
 * Versiones de presupuestos aceptados: agregar cantidad y cambiar precio de líneas existentes.
 */
import { z } from 'zod';
import { calculateQuoteLineAmounts, type QuoteLineBillingModeValue } from './quote-calculations';

const decimals = (places: number) => (value: number) =>
  Math.abs(Math.round(value * 10 ** places) - value * 10 ** places) < 1e-6;

/** Validación de la enmienda en el servidor (columnas DECIMAL(12,3) cantidad y DECIMAL(12,2) precio) */
export const quoteVersionInputSchema = z.object({
  changes: z
    .array(
      z.object({
        lineId: z.string().min(1),
        addQuantity: z
          .number()
          .finite()
          .nonnegative('Los valores no pueden ser negativos')
          .max(999_999_999, 'Cantidad demasiado grande')
          .refine(decimals(3), 'La cantidad admite hasta 3 decimales'),
        newUnitPrice: z
          .number()
          .finite()
          .nonnegative('Los valores no pueden ser negativos')
          .max(9_999_999_999, 'Precio demasiado grande')
          .refine(decimals(2), 'El precio admite hasta 2 decimales')
          .nullable(),
      }),
    )
    .min(1),
  reason: z.string().max(500, 'El motivo admite hasta 500 caracteres').optional(),
});

export type VersionLineChange = {
  lineId: string;
  addQuantity: number;
  newUnitPrice: number | null;
};

export type QuoteVersionSnapshotLine = {
  id: string;
  productId: string;
  description: string;
  billingMode: QuoteLineBillingModeValue;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  discountPercent: number | null;
  discountAmount: number | null;
  subtotal: number;
  vatAmount: number;
  total: number;
  invoicedQty: number;
};

export type VersionChangeDescription = {
  description: string;
  quantity?: { from: number; to: number };
  unitPrice?: { from: number; to: number };
};

const cents = (value: number) => Math.round(value * 100);
const thousandths = (value: number) => Math.round(value * 1000);

/** Motivo por el que la enmienda no es válida, o `null`. */
export function amendmentError(
  lines: Array<{ id: string; billingMode: QuoteLineBillingModeValue; unitPrice?: number }>,
  changes: VersionLineChange[],
): string | null {
  let effective = false;
  for (const change of changes) {
    const line = lines.find((l) => l.id === change.lineId);
    if (!line) return 'Línea no encontrada';
    if (change.addQuantity < 0 || (change.newUnitPrice != null && change.newUnitPrice < 0)) {
      return 'Los valores no pueden ser negativos';
    }
    if (change.addQuantity > 0 && line.billingMode === 'CONSUMPTION') {
      return 'Las líneas a consumo no tienen cantidad';
    }
    const priceChanged =
      change.newUnitPrice != null &&
      (line.unitPrice == null || cents(change.newUnitPrice) !== cents(line.unitPrice));
    if (change.addQuantity > 0 || priceChanged) effective = true;
  }
  return effective ? null : 'Indicá al menos un cambio de cantidad o precio';
}

/** Aplica cantidad y precio nuevos y recalcula los importes de cada línea. */
export function applyAmendment(
  lines: QuoteVersionSnapshotLine[],
  changes: VersionLineChange[],
): QuoteVersionSnapshotLine[] {
  return lines.map((line) => {
    const change = changes.find((c) => c.lineId === line.id);
    if (!change) return line;
    const quantity =
      line.billingMode === 'CONSUMPTION' ? 0 : thousandths(line.quantity + change.addQuantity) / 1000;
    const unitPrice = change.newUnitPrice ?? line.unitPrice;
    const amounts = calculateQuoteLineAmounts({
      billingMode: line.billingMode,
      quantity,
      unitPrice,
      vatRate: line.vatRate,
      discountPercent: line.discountPercent,
      discountAmount: line.discountAmount,
    });
    return {
      ...line,
      quantity,
      unitPrice,
      subtotal: amounts.subtotal,
      vatAmount: amounts.vatAmount,
      total: amounts.total,
    };
  });
}

/** Qué cambió entre dos versiones, por línea (solo las líneas con cambios). */
export function describeVersionChanges(
  before: QuoteVersionSnapshotLine[],
  after: QuoteVersionSnapshotLine[],
): VersionChangeDescription[] {
  const result: VersionChangeDescription[] = [];
  for (const prev of before) {
    const next = after.find((l) => l.id === prev.id);
    if (!next) continue;
    const change: VersionChangeDescription = { description: prev.description };
    if (thousandths(prev.quantity) !== thousandths(next.quantity)) {
      change.quantity = { from: prev.quantity, to: next.quantity };
    }
    if (cents(prev.unitPrice) !== cents(next.unitPrice)) {
      change.unitPrice = { from: prev.unitPrice, to: next.unitPrice };
    }
    if (change.quantity || change.unitPrice) result.push(change);
  }
  return result;
}
