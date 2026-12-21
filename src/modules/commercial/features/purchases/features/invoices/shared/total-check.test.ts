import { describe, expect, it } from 'vitest';
import { checkPrintedTotal } from './total-check';
import type { PurchaseInvoiceFormInput } from './validators';

const values = (printedTotal?: string): Partial<PurchaseInvoiceFormInput> => ({
  lines: [
    { description: 'x', quantity: '1', unitCost: '1000', vatRate: '21', lineType: 'TAXED' },
  ],
  perceptions: [{ type: 'IIBB', rate: '3', baseAmount: '1000', amount: '30' }],
  printedTotal,
});

describe('checkPrintedTotal', () => {
  it('coincide exacto', () => {
    expect(checkPrintedTotal(values('1240'))).toEqual({
      calculated: 1240,
      printed: 1240,
      difference: 0,
      matches: true,
    });
  });

  it('hasta $1 es redondeo, en los dos sentidos, y muestra la diferencia sin el ajuste', () => {
    expect(checkPrintedTotal(values('1241'))).toMatchObject({ difference: 1, matches: true });
    expect(checkPrintedTotal(values('1239'))).toMatchObject({ difference: 1, matches: true });
    expect(checkPrintedTotal(values('1240.02'))).toMatchObject({ calculated: 1240, difference: 0.02 });
  });

  it('más de $1 no coincide', () => {
    expect(checkPrintedTotal(values('1241.01'))).toMatchObject({ difference: 1.01, matches: false });
    expect(checkPrintedTotal(values('1000'))).toMatchObject({ difference: 240, matches: false });
  });

  it('sin total impreso no hay nada que comparar', () => {
    expect(checkPrintedTotal(values())).toBeNull();
    expect(checkPrintedTotal(values(''))).toBeNull();
  });
});
