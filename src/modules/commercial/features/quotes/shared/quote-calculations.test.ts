import { describe, expect, it } from 'vitest';
import {
  calculateQuoteLineAmounts,
  computeQuoteAmounts,
  type QuoteLineCalcInput,
} from './quote-calculations';

const fixed = (quantity: number, unitPrice: number): QuoteLineCalcInput => ({
  billingMode: 'FIXED',
  quantity,
  unitPrice,
  vatRate: 21,
  discountPercent: null,
  discountAmount: null,
});

const consumption = (unitPrice: number): QuoteLineCalcInput => ({
  billingMode: 'CONSUMPTION',
  quantity: 0,
  unitPrice,
  vatRate: 21,
  discountPercent: null,
  discountAmount: null,
});

const meyroLines = [fixed(12, 560), fixed(2, 225), consumption(45), consumption(65), consumption(80)];

describe('calculateQuoteLineAmounts', () => {
  it('fixed line keeps current math', () => {
    const r = calculateQuoteLineAmounts(fixed(12, 560));
    expect(r.subtotal).toBe(6720);
    expect(r.vatAmount).toBe(1411.2);
    expect(r.total).toBe(8131.2);
  });

  it('consumption line contributes zero', () => {
    const r = calculateQuoteLineAmounts({ ...consumption(45), discountPercent: 10 });
    expect(r.subtotal).toBe(0);
    expect(r.vatAmount).toBe(0);
    expect(r.total).toBe(0);
  });
});

describe('computeQuoteAmounts', () => {
  it('quote totals ignore consumption lines', () => {
    const r = computeQuoteAmounts({
      lines: meyroLines,
      globalDiscountPercent: null,
      globalDiscountAmount: null,
    });
    expect(r.subtotal).toBe(7170);
    expect(r.vatAmount).toBe(1505.7);
    expect(r.total).toBe(8675.7);
    expect(r.lines).toHaveLength(5);
  });

  it('global discount spreads only over fixed lines', () => {
    const r = computeQuoteAmounts({
      lines: meyroLines,
      globalDiscountPercent: 10,
      globalDiscountAmount: null,
    });
    expect(r.subtotal).toBe(6453);
    expect(r.discountTotal).toBe(717);
  });
});
