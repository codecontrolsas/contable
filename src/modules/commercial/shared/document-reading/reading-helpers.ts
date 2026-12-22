import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';

type ReadLine = ReadInvoice['lines'][number];

/** Redondea sin arrastrar errores de coma flotante. */
export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(Number((value * factor).toPrecision(12))) / factor;
}

export const toCents = (value: number): number => Math.round(roundTo(value, 2) * 100);

/** Importe de la línea: el subtotal, o precio × cantidad; null si no se leyó. */
export function readAmount(line: ReadLine): number | null {
  return line.subtotal ?? (line.unitPrice === null ? null : line.unitPrice * (line.quantity ?? 1));
}

const absolute = (value: number | null): number | null => (value === null ? null : Math.abs(value));

/**
 * Hay notas de crédito que imprimen todos los importes en negativo: se cargan en positivo, porque el
 * tipo de comprobante ya dice que restan. Si solo algunas líneas son negativas, son descuentos y se
 * reparten como en una factura. Devuelve la misma lectura si no hay nada que dar vuelta.
 */
export function withPositiveCreditNote(reading: ReadInvoice): ReadInvoice {
  if (!reading.voucherType?.startsWith('NOTA_CREDITO_')) return reading;
  const amounts = reading.lines.map(readAmount).filter((amount) => amount !== null);
  if (!amounts.some((amount) => amount < 0) || amounts.some((amount) => amount > 0)) return reading;
  return {
    ...reading,
    lines: reading.lines.map((line) => ({
      ...line,
      quantity: absolute(line.quantity),
      unitPrice: absolute(line.unitPrice),
      subtotal: absolute(line.subtotal),
    })),
    perceptions: reading.perceptions.map((item) => ({
      ...item,
      baseAmount: absolute(item.baseAmount),
      amount: absolute(item.amount),
    })),
    total: absolute(reading.total),
  };
}
