import type { InvoiceLineType } from '@/generated/prisma/enums';

export interface PurchaseAmountLine {
  quantity: number;
  unitCost: number;
  vatRate: number;
  lineType: InvoiceLineType; // TAXED | NON_TAXED | EXEMPT
  printedSubtotal?: number | null; // importe impreso; prevalece dentro de la tolerancia
  printedVatAmount?: number | null; // IVA impreso o guardado; prevalece dentro de la tolerancia
}

export interface PurchaseAmounts {
  lines: { subtotal: number; vatAmount: number; total: number }[];
  subtotal: number;
  netTaxed: number;
  netNonTaxed: number;
  netExempt: number;
  vatAmount: number;
  otherTaxes: number;
  total: number;
}

/** Diferencia máxima (en pesos) entre un total o un IVA impreso y el calculado que se acepta. */
export const TOTAL_TOLERANCE = 1;

/** Pesos a centavos enteros, sin arrastrar errores de coma flotante. */
const toCents = (value: number): number => Math.round(Number((value * 100).toPrecision(12)));
const fromCents = (cents: number): number => cents / 100;

/**
 * Única fuente de cálculo de importes de una factura de compra.
 * Trabaja en centavos enteros; cada línea se redondea antes de sumar.
 */
export function computePurchaseAmounts(input: {
  lines: PurchaseAmountLine[];
  perceptions: { amount: number }[];
  untypedTaxes?: number; // tributos importados de AFIP sin percepción detallada
  printedTotal?: number | null;
}): PurchaseAmounts {
  const rows = input.lines.map((l) => {
    const raw = l.quantity * l.unitCost;
    // El costo se guarda con 2 decimales: el error posible crece con la cantidad.
    const tolerance = 1 + l.quantity * 0.005;
    const usePrinted =
      l.printedSubtotal != null && Math.abs(l.printedSubtotal - raw) <= tolerance;
    const subtotal = toCents(usePrinted ? (l.printedSubtotal as number) : raw);
    if (l.lineType !== 'TAXED') return { type: l.lineType, subtotal, vatAmount: 0 };

    const calculatedVat = Math.round((subtotal * l.vatRate) / 100);
    const printedVat = l.printedVatAmount != null ? toCents(l.printedVatAmount) : calculatedVat;
    const usePrintedVat = Math.abs(printedVat - calculatedVat) <= toCents(TOTAL_TOLERANCE);
    return { type: l.lineType, subtotal, vatAmount: usePrintedVat ? printedVat : calculatedVat };
  });

  const otherTaxes =
    input.perceptions.reduce((acc, p) => acc + toCents(p.amount), 0) + toCents(input.untypedTaxes ?? 0);

  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((acc, r) => acc + pick(r), 0);
  const calculatedTotal = sum((r) => r.subtotal + r.vatAmount) + otherTaxes;

  // Ajuste de centavos hacia el total impreso, sin recalcular el IVA de la línea.
  if (input.printedTotal != null && rows.length > 0) {
    const diff = toCents(input.printedTotal) - calculatedTotal;
    if (diff !== 0 && Math.abs(diff) <= toCents(TOTAL_TOLERANCE)) {
      const largest = rows.reduce((best, r) => (r.subtotal > best.subtotal ? r : best), rows[0]);
      largest.subtotal += diff;
    }
  }

  const net = (type: InvoiceLineType) =>
    fromCents(rows.filter((r) => r.type === type).reduce((acc, r) => acc + r.subtotal, 0));
  const subtotal = sum((r) => r.subtotal);
  const vatAmount = sum((r) => r.vatAmount);

  return {
    lines: rows.map((r) => ({
      subtotal: fromCents(r.subtotal),
      vatAmount: fromCents(r.vatAmount),
      total: fromCents(r.subtotal + r.vatAmount),
    })),
    subtotal: fromCents(subtotal),
    netTaxed: net('TAXED'),
    netNonTaxed: net('NON_TAXED'),
    netExempt: net('EXEMPT'),
    vatAmount: fromCents(vatAmount),
    otherTaxes: fromCents(otherTaxes),
    total: fromCents(subtotal + vatAmount + otherTaxes),
  };
}
