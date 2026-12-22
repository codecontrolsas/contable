import type { InvoiceLineType, PerceptionType } from '@/generated/prisma/enums';
import { computePurchaseAmounts, type PurchaseAmounts } from './amounts';
import type { PurchaseInvoiceFormInput } from './validators';

/** Texto del formulario a número: vacío, inválido o negativo cuenta como 0. */
const toAmount = (value: string | null | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

/** Igual que `toAmount`, pero distingue "sin dato" (null). */
const toOptionalAmount = (value: string | null | undefined): number | null =>
  value ? toAmount(value) : null;

/** Importes de la factura a partir de los textos del formulario. */
export function formAmounts(values: Partial<PurchaseInvoiceFormInput>): PurchaseAmounts {
  return computePurchaseAmounts({
    lines: (values.lines ?? []).map((line) => ({
      quantity: toAmount(line.quantity),
      unitCost: toAmount(line.unitCost),
      vatRate: toAmount(line.vatRate),
      lineType: line.lineType,
      printedSubtotal: toOptionalAmount(line.printedSubtotal),
      printedVatAmount: toOptionalAmount(line.printedVatAmount),
    })),
    perceptions: (values.perceptions ?? []).map((p) => ({ amount: toAmount(p.amount) })),
    untypedTaxes: toAmount(values.untypedTaxes),
    printedTotal: toOptionalAmount(values.printedTotal),
  });
}

/** Importe de una percepción, o null si falta la base o la alícuota. */
export function perceptionAmount(rate: string, baseAmount: string): string | null {
  const cents = Math.round(Number((toAmount(rate) * toAmount(baseAmount)).toPrecision(12)));
  return cents > 0 ? (cents / 100).toFixed(2) : null;
}

type PrintedField = `lines.${number}.${'printedSubtotal' | 'printedVatAmount'}` | 'printedTotal';

const LINE_NET_FIELD = /^lines\.(\d+)\.(?:quantity|unitCost)$/;
const LINE_VAT_FIELD = /^lines\.(\d+)\.(?:quantity|unitCost|vatRate|lineType)$/;
const AMOUNT_FIELD =
  /^(?:lines(?:\.\d+\.(?:quantity|unitCost|vatRate|lineType))?|perceptions(?:\.\d+\.(?:rate|baseAmount|amount))?|untypedTaxes)$/;

/**
 * Importes impresos que dejan de valer cuando cambia `field`; si no se borran,
 * taparían la corrección del usuario. En el alta el total impreso se conserva:
 * es el del comprobante. Agregar o quitar filas llega como `lines` o `perceptions`.
 * Elegir un producto no cuenta: si trae otro costo o alícuota, esos campos cambian aparte.
 */
export function stalePrintedFields(field: string, mode: 'create' | 'edit'): PrintedField[] {
  const stale: PrintedField[] = [];
  const net = LINE_NET_FIELD.exec(field);
  if (net) stale.push(`lines.${Number(net[1])}.printedSubtotal`);
  const vat = LINE_VAT_FIELD.exec(field);
  if (vat) stale.push(`lines.${Number(vat[1])}.printedVatAmount`);
  if (mode === 'edit' && AMOUNT_FIELD.test(field)) stale.push('printedTotal');
  return stale;
}

/** Tributos que no están detallados como percepción (p. ej. los importados de AFIP). */
export function untypedTaxesOf(otherTaxes: number, perceptions: { amount: number }[]): number {
  const detailed = perceptions.reduce((acc, p) => acc + p.amount, 0);
  return Math.max(0, Math.round((otherTaxes - detailed) * 100) / 100);
}

interface SavedInvoiceAmounts {
  lines: {
    productId: string | null;
    description: string;
    quantity: number;
    unitCost: number;
    vatRate: number;
    lineType: InvoiceLineType;
    subtotal: number;
    vatAmount: number;
    total: number;
  }[];
  perceptions: {
    type: PerceptionType;
    jurisdiction: string | null;
    rate: number;
    baseAmount: number;
    amount: number;
  }[];
  otherTaxes: number;
  total: number;
}

/**
 * Líneas, percepciones y totales guardados, como valores del formulario. Los importes
 * guardados viajan como impresos para que guardar sin tocar nada no los recalcule.
 */
export function savedInvoiceToFormAmounts(
  invoice: SavedInvoiceAmounts
): Pick<PurchaseInvoiceFormInput, 'lines' | 'perceptions' | 'printedTotal' | 'untypedTaxes'> {
  // Una importación de AFIP sin netos tiene una sola línea igual al total, que ya incluye
  // los tributos: sumarlos otra vez subiría el total de la factura.
  const outsideLines = invoice.total - invoice.lines.reduce((acc, line) => acc + line.total, 0);
  const untypedTaxes = untypedTaxesOf(Math.min(invoice.otherTaxes, outsideLines), invoice.perceptions);

  return {
    lines: invoice.lines.map((line) => ({
      productId: line.productId || undefined,
      description: line.description,
      quantity: line.quantity.toString(),
      unitCost: line.unitCost.toString(),
      vatRate: line.vatRate.toString(),
      lineType: line.lineType,
      printedSubtotal: line.subtotal.toFixed(2),
      printedVatAmount: line.vatAmount.toFixed(2),
    })),
    perceptions: invoice.perceptions.map((p) => ({
      type: p.type,
      jurisdiction: p.jurisdiction ?? undefined,
      rate: p.rate.toString(),
      baseAmount: p.baseAmount.toString(),
      amount: p.amount.toString(),
    })),
    printedTotal: invoice.total.toFixed(2),
    untypedTaxes: untypedTaxes > 0 ? untypedTaxes.toFixed(2) : undefined,
  };
}
