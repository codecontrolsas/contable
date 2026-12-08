/**
 * Cálculo de importes de presupuestos.
 * Las líneas a consumo (CONSUMPTION) no tienen cantidad: no suman al total del presupuesto.
 */

export type QuoteLineBillingModeValue = 'FIXED' | 'CONSUMPTION';

export type QuoteLineCalcInput = {
  billingMode: QuoteLineBillingModeValue;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  discountPercent: number | null;
  discountAmount: number | null;
};

export type QuoteLineAmounts = {
  baseAmount: number;
  discountValue: number;
  subtotal: number;
  vatAmount: number;
  total: number;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

export function calculateQuoteLineAmounts(line: QuoteLineCalcInput): QuoteLineAmounts {
  if (line.billingMode === 'CONSUMPTION') {
    return { baseAmount: 0, discountValue: 0, subtotal: 0, vatAmount: 0, total: 0 };
  }

  const baseAmount = line.quantity * line.unitPrice;

  let discountValue = 0;
  if (line.discountPercent != null && line.discountPercent > 0) {
    discountValue = baseAmount * (line.discountPercent / 100);
  } else if (line.discountAmount != null && line.discountAmount > 0) {
    discountValue = Math.min(line.discountAmount, baseAmount);
  }

  const subtotal = baseAmount - discountValue;
  const vatAmount = subtotal * (line.vatRate / 100);
  const total = subtotal + vatAmount;

  return {
    baseAmount: round2(baseAmount),
    discountValue: round2(discountValue),
    subtotal: round2(subtotal),
    vatAmount: round2(vatAmount),
    total: round2(total),
  };
}

function calculateGlobalDiscount(
  sumLineSubtotals: number,
  globalDiscountPercent: number | null,
  globalDiscountAmount: number | null,
): number {
  if (globalDiscountPercent != null && globalDiscountPercent > 0) {
    return round2(sumLineSubtotals * (globalDiscountPercent / 100));
  }
  if (globalDiscountAmount != null && globalDiscountAmount > 0) {
    return round2(Math.min(globalDiscountAmount, sumLineSubtotals));
  }
  return 0;
}

export function computeQuoteAmounts(input: {
  lines: QuoteLineCalcInput[];
  globalDiscountPercent: number | null;
  globalDiscountAmount: number | null;
}): {
  lines: QuoteLineAmounts[];
  subtotal: number;
  vatAmount: number;
  total: number;
  totalBeforeDiscount: number;
  discountTotal: number;
} {
  const lines = input.lines.map(calculateQuoteLineAmounts);
  const sumLineSubtotals = lines.reduce((acc, l) => acc + l.subtotal, 0);
  const totalLineDiscounts = lines.reduce((acc, l) => acc + l.discountValue, 0);

  const globalDiscount = calculateGlobalDiscount(
    sumLineSubtotals,
    input.globalDiscountPercent,
    input.globalDiscountAmount,
  );

  let subtotal: number;
  let vatAmount: number;
  if (globalDiscount <= 0 || sumLineSubtotals <= 0) {
    subtotal = sumLineSubtotals;
    vatAmount = lines.reduce((acc, l, i) => acc + l.subtotal * (input.lines[i].vatRate / 100), 0);
  } else {
    // El descuento global se reparte en proporción al subtotal (las líneas a consumo tienen subtotal 0)
    vatAmount = 0;
    for (const [i, line] of lines.entries()) {
      const weight = line.subtotal / sumLineSubtotals;
      const discountedBase = line.subtotal - globalDiscount * weight;
      vatAmount += discountedBase * (input.lines[i].vatRate / 100);
    }
    subtotal = round2(sumLineSubtotals - globalDiscount);
    vatAmount = round2(vatAmount);
  }

  return {
    lines,
    subtotal: round2(subtotal),
    vatAmount: round2(vatAmount),
    total: round2(subtotal + vatAmount),
    totalBeforeDiscount: round2(sumLineSubtotals),
    discountTotal: round2(totalLineDiscounts + globalDiscount),
  };
}
