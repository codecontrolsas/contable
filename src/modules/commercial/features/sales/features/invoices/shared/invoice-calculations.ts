/**
 * Cálculo de importes de facturas de venta (funciones puras).
 * Factura B: precios con IVA incluido (Régimen de Transparencia Fiscal - Ley 27.743).
 * Facturas con moneda de referencia: los importes de entrada están en esa moneda y se
 * convierten a pesos con el TC de emisión antes de calcular.
 */
import { roundMoney, toArs } from '@/modules/commercial/shared/exchange-difference';
import { PRINTED_TOTAL_TOLERANCE } from '@/modules/commercial/shared/document-reading/types';

// Calcular totales de una línea
export function calculateLineAmounts(
  quantity: number,
  unitPrice: number,
  vatRate: number,
  discountPercent: number | null,
  discountAmount: number | null,
  // Factura B (Régimen de Transparencia Fiscal - Ley 27.743): el precio ingresado
  // ya incluye el IVA. El total del ítem = precio, y el IVA "contenido" se extrae
  // del total (total - total/(1+alícuota)).
  vatIncluded = false,
): {
  baseAmount: number;
  discountValue: number;
  subtotal: number;
  vatAmount: number;
  total: number;
} {
  const baseAmount = quantity * unitPrice;

  let discountValue = 0;
  if (discountPercent != null && discountPercent > 0) {
    discountValue = baseAmount * (discountPercent / 100);
  } else if (discountAmount != null && discountAmount > 0) {
    discountValue = Math.min(discountAmount, baseAmount);
  }

  if (vatIncluded) {
    const total = Math.round((baseAmount - discountValue) * 100) / 100;
    const subtotal = Math.round((total / (1 + vatRate / 100)) * 100) / 100;
    const vatAmount = Math.round((total - subtotal) * 100) / 100;
    return {
      baseAmount: Math.round(baseAmount * 100) / 100,
      discountValue: Math.round(discountValue * 100) / 100,
      subtotal,
      vatAmount,
      total,
    };
  }

  const subtotal = baseAmount - discountValue;
  const vatAmount = subtotal * (vatRate / 100);
  const total = subtotal + vatAmount;

  return {
    baseAmount: Math.round(baseAmount * 100) / 100,
    discountValue: Math.round(discountValue * 100) / 100,
    subtotal: Math.round(subtotal * 100) / 100,
    vatAmount: Math.round(vatAmount * 100) / 100,
    total: Math.round(total * 100) / 100,
  };
}

export function calculateGlobalDiscount(
  sumLineSubtotals: number,
  globalDiscountPercent: number | null,
  globalDiscountAmount: number | null,
): number {
  if (globalDiscountPercent != null && globalDiscountPercent > 0) {
    return Math.round(sumLineSubtotals * (globalDiscountPercent / 100) * 100) / 100;
  }
  if (globalDiscountAmount != null && globalDiscountAmount > 0) {
    return Math.round(Math.min(globalDiscountAmount, sumLineSubtotals) * 100) / 100;
  }
  return 0;
}

export function calculateInvoiceTotalsWithGlobalDiscount(
  linesData: Array<{ subtotal: number; vatRate: number; total: number }>,
  globalDiscount: number,
  // Factura B: los importes de línea vienen con IVA incluido (total = gross);
  // el descuento global se aplica sobre el gross y el neto/IVA se re-extrae.
  vatIncluded = false,
): { invoiceSubtotal: number; invoiceVatAmount: number } {
  if (vatIncluded) {
    const sumLineGross = linesData.reduce((acc, l) => acc + l.total, 0);

    if (globalDiscount <= 0 || sumLineGross <= 0) {
      return {
        invoiceSubtotal: Math.round(linesData.reduce((acc, l) => acc + l.subtotal, 0) * 100) / 100,
        invoiceVatAmount:
          Math.round(linesData.reduce((acc, l) => acc + (l.total - l.subtotal), 0) * 100) / 100,
      };
    }

    let invoiceSubtotal = 0;
    let invoiceVatAmount = 0;
    for (const line of linesData) {
      const weight = line.total / sumLineGross;
      const grossAfterDiscount = line.total - globalDiscount * weight;
      const net = grossAfterDiscount / (1 + line.vatRate / 100);
      invoiceSubtotal += net;
      invoiceVatAmount += grossAfterDiscount - net;
    }

    return {
      invoiceSubtotal: Math.round(invoiceSubtotal * 100) / 100,
      invoiceVatAmount: Math.round(invoiceVatAmount * 100) / 100,
    };
  }

  const sumLineSubtotals = linesData.reduce((acc, l) => acc + l.subtotal, 0);

  if (globalDiscount <= 0 || sumLineSubtotals <= 0) {
    return {
      invoiceSubtotal: sumLineSubtotals,
      invoiceVatAmount: linesData.reduce(
        (acc, l) => acc + l.subtotal * (l.vatRate / 100),
        0,
      ),
    };
  }

  let invoiceVatAmount = 0;
  for (const line of linesData) {
    const weight = line.subtotal / sumLineSubtotals;
    const lineGlobalDiscount = globalDiscount * weight;
    const discountedBase = line.subtotal - lineGlobalDiscount;
    invoiceVatAmount += discountedBase * (line.vatRate / 100);
  }

  return {
    invoiceSubtotal: Math.round((sumLineSubtotals - globalDiscount) * 100) / 100,
    invoiceVatAmount: Math.round(invoiceVatAmount * 100) / 100,
  };
}

export interface InvoiceAmountsInput {
  voucherType: string;
  currency: 'ARS' | 'USD';
  exchangeRate: number | null;
  globalDiscountPercent: number | null;
  globalDiscountAmount: number | null;
  lines: Array<{
    quantity: number;
    unitPrice: number;
    vatRate: number;
    discountPercent: number | null;
    discountAmount: number | null;
  }>;
  /** Total impreso en el comprobante (solo ARS): absorbe diferencias de redondeo de hasta PRINTED_TOTAL_TOLERANCE */
  printedTotal?: number | null;
}

/** Importes completos de una factura, en pesos. Para USD convierte precios y descuentos en importe. */
export function computeInvoiceAmounts(input: InvoiceAmountsInput) {
  const isForeign = input.currency !== 'ARS';
  const rate = isForeign ? input.exchangeRate : null;
  if (isForeign && (!rate || rate <= 0)) throw new Error('El tipo de cambio debe ser mayor a 0');
  const toPesos = (value: number | null) => (value == null || rate == null ? value : toArs(value, rate));

  const vatIncluded = input.voucherType.includes('_B');
  let totalLineDiscounts = 0;

  const lines = input.lines.map((line) => {
    const unitPrice = toPesos(line.unitPrice) as number;
    const discountAmount = toPesos(line.discountAmount);
    const amounts = calculateLineAmounts(
      line.quantity,
      unitPrice,
      line.vatRate,
      line.discountPercent,
      discountAmount,
      vatIncluded,
    );
    totalLineDiscounts += amounts.discountValue;
    return { ...amounts, unitPrice, discountAmount };
  });

  const sumLineSubtotals = lines.reduce((acc, l) => acc + l.subtotal, 0);
  const sumLineGross = lines.reduce((acc, l) => acc + l.total, 0);
  // El descuento global se aplica sobre el neto (A/C) o sobre el gross (B)
  const discountBase = vatIncluded ? sumLineGross : sumLineSubtotals;
  const globalDiscountAmount = toPesos(input.globalDiscountAmount);
  const globalDiscount = calculateGlobalDiscount(discountBase, input.globalDiscountPercent, globalDiscountAmount);

  const { invoiceSubtotal, invoiceVatAmount } = calculateInvoiceTotalsWithGlobalDiscount(
    input.lines.map((line, i) => ({ subtotal: lines[i].subtotal, vatRate: line.vatRate, total: lines[i].total })),
    globalDiscount,
    vatIncluded,
  );

  let subtotal = roundMoney(invoiceSubtotal);
  let total = roundMoney(invoiceSubtotal + invoiceVatAmount);

  // Total impreso: la diferencia de centavos va al neto de la línea de mayor total; el IVA no se toca
  if (!isForeign && input.printedTotal != null && lines.length > 0) {
    const difference = roundMoney(input.printedTotal - total);
    if (difference !== 0 && Math.abs(difference) <= PRINTED_TOTAL_TOLERANCE) {
      let target = 0;
      lines.forEach((l, i) => {
        if (l.total > lines[target].total) target = i;
      });
      lines[target] = {
        ...lines[target],
        subtotal: roundMoney(lines[target].subtotal + difference),
        total: roundMoney(lines[target].total + difference),
      };
      subtotal = roundMoney(subtotal + difference);
      total = roundMoney(total + difference);
    }
  }

  return {
    lines,
    subtotal,
    vatAmount: roundMoney(invoiceVatAmount),
    total,
    globalDiscountAmount,
    totalBeforeDiscount: roundMoney(discountBase),
    discountTotal: roundMoney(totalLineDiscounts + globalDiscount),
    currency: input.currency,
    exchangeRate: rate,
    foreignTotal: rate == null ? null : roundMoney(total / rate),
  };
}
