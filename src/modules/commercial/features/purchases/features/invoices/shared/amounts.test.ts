import { describe, expect, it } from 'vitest';
import { computePurchaseAmounts } from './amounts';

const line = (o = {}) => ({ quantity: 1, unitCost: 100, vatRate: 21, lineType: 'TAXED' as const, ...o });

describe('computePurchaseAmounts', () => {
  it('separa gravado, no gravado y exento, y suma percepciones al total', () => {
    const r = computePurchaseAmounts({
      lines: [line({ unitCost: 1000 }), line({ lineType: 'NON_TAXED', unitCost: 50 }), line({ lineType: 'EXEMPT', unitCost: 30 })],
      perceptions: [{ amount: 30 }],
    });
    expect(r).toMatchObject({ netTaxed: 1000, netNonTaxed: 50, netExempt: 30, subtotal: 1080, vatAmount: 210, otherTaxes: 30, total: 1320 });
  });

  it('usa el subtotal impreso cuando el costo perdió decimales', () => {
    const r = computePurchaseAmounts({ lines: [line({ quantity: 1000, unitCost: 1.23, printedSubtotal: 1234.5 })], perceptions: [] });
    expect(r.lines[0].subtotal).toBe(1234.5);
  });

  it('ignora el subtotal impreso si no corresponde a la línea', () => {
    const r = computePurchaseAmounts({ lines: [line({ printedSubtotal: 500 })], perceptions: [] });
    expect(r.subtotal).toBe(100);
  });

  it('ajusta centavos en la línea mayor para llegar al total impreso', () => {
    const r = computePurchaseAmounts({ lines: [line(), line({ unitCost: 200 })], perceptions: [], printedTotal: 363.02 });
    expect(r.total).toBe(363.02);
    expect(r.lines[1].subtotal).toBe(200.02);
    expect(r.subtotal + r.vatAmount + r.otherTaxes).toBeCloseTo(r.total, 2);
  });

  it('no ajusta diferencias mayores a $1', () => {
    expect(computePurchaseAmounts({ lines: [line()], perceptions: [], printedTotal: 125 }).total).toBe(121);
  });

  it('suma los tributos sin tipificar a otherTaxes y al total', () => {
    const r = computePurchaseAmounts({ lines: [line()], perceptions: [{ amount: 10 }], untypedTaxes: 5.5 });
    expect(r.otherTaxes).toBe(15.5);
    expect(r.total).toBe(136.5);
  });

  it('lleva IVA 0 en líneas no gravadas y exentas aunque tengan alícuota', () => {
    const r = computePurchaseAmounts({ lines: [line({ lineType: 'NON_TAXED' }), line({ lineType: 'EXEMPT' })], perceptions: [] });
    expect(r.vatAmount).toBe(0);
    expect(r.total).toBe(200);
  });
});
