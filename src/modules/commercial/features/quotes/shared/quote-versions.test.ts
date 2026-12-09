import { describe, expect, it } from 'vitest';
import {
  amendmentError,
  applyAmendment,
  describeVersionChanges,
  quoteVersionInputSchema,
  type QuoteVersionSnapshotLine,
} from './quote-versions';

const subscription: QuoteVersionSnapshotLine = {
  id: 'l1',
  productId: 'p1',
  description: 'Abono mensual',
  billingMode: 'FIXED',
  quantity: 12,
  unitPrice: 560,
  vatRate: 21,
  discountPercent: null,
  discountAmount: null,
  subtotal: 6720,
  vatAmount: 1411.2,
  total: 8131.2,
  invoicedQty: 12,
};

const hours: QuoteVersionSnapshotLine = {
  ...subscription,
  id: 'l2',
  description: 'Hora de soporte',
  billingMode: 'CONSUMPTION',
  quantity: 0,
  unitPrice: 45,
  subtotal: 0,
  vatAmount: 0,
  total: 0,
  invoicedQty: 37,
};

describe('applyAmendment', () => {
  it('renewal adds 12 months at new price', () => {
    const [line] = applyAmendment([subscription], [{ lineId: 'l1', addQuantity: 12, newUnitPrice: 600 }]);
    expect(line.quantity).toBe(24);
    expect(line.unitPrice).toBe(600);
    expect(line.subtotal).toBe(14400);
    expect(line.total).toBe(17424);
    expect(line.invoicedQty).toBe(12);
  });

  it('price change only keeps quantity', () => {
    const [, line] = applyAmendment([subscription, hours], [{ lineId: 'l2', addQuantity: 0, newUnitPrice: 50 }]);
    expect(line.quantity).toBe(0);
    expect(line.unitPrice).toBe(50);
    expect(line.total).toBe(0);
  });
});

describe('amendmentError', () => {
  const lines = [subscription, hours];

  it('rejects empty amendment', () => {
    expect(amendmentError(lines, [{ lineId: 'l1', addQuantity: 0, newUnitPrice: null }])).toBe(
      'Indicá al menos un cambio de cantidad o precio',
    );
  });

  it('rejects same price as no change', () => {
    expect(amendmentError(lines, [{ lineId: 'l1', addQuantity: 0, newUnitPrice: 560 }])).toBe(
      'Indicá al menos un cambio de cantidad o precio',
    );
  });

  it('rejects quantity on consumption line', () => {
    expect(amendmentError(lines, [{ lineId: 'l2', addQuantity: 5, newUnitPrice: null }])).toBe(
      'Las líneas a consumo no tienen cantidad',
    );
  });

  it('rejects negative values', () => {
    expect(amendmentError(lines, [{ lineId: 'l1', addQuantity: -1, newUnitPrice: null }])).toBe(
      'Los valores no pueden ser negativos',
    );
    expect(amendmentError(lines, [{ lineId: 'l1', addQuantity: 0, newUnitPrice: -5 }])).toBe(
      'Los valores no pueden ser negativos',
    );
  });

  it('rejects unknown line', () => {
    expect(amendmentError(lines, [{ lineId: 'x', addQuantity: 1, newUnitPrice: null }])).toBe(
      'Línea no encontrada',
    );
  });

  it('accepts a renewal', () => {
    expect(amendmentError(lines, [{ lineId: 'l1', addQuantity: 12, newUnitPrice: 600 }])).toBeNull();
  });
});

describe('describeVersionChanges', () => {
  it('describes quantity and price changes', () => {
    const after = applyAmendment([subscription, hours], [
      { lineId: 'l1', addQuantity: 12, newUnitPrice: 600 },
      { lineId: 'l2', addQuantity: 0, newUnitPrice: 50 },
    ]);
    expect(describeVersionChanges([subscription, hours], after)).toEqual([
      { description: 'Abono mensual', quantity: { from: 12, to: 24 }, unitPrice: { from: 560, to: 600 } },
      { description: 'Hora de soporte', unitPrice: { from: 45, to: 50 } },
    ]);
  });

  it('omits unchanged lines', () => {
    expect(describeVersionChanges([subscription], [subscription])).toEqual([]);
  });
});

describe('quoteVersionInputSchema', () => {
  const valid = { changes: [{ lineId: 'l1', addQuantity: 12, newUnitPrice: 600 }], reason: 'Renovación' };

  it('accepts a renewal', () => {
    expect(quoteVersionInputSchema.safeParse(valid).success).toBe(true);
  });
  it('rejects price with more than 2 decimals', () => {
    const r = quoteVersionInputSchema.safeParse({ changes: [{ lineId: 'l1', addQuantity: 0, newUnitPrice: 10.005 }] });
    expect(r.success).toBe(false);
  });
  it('rejects quantity with more than 3 decimals', () => {
    const r = quoteVersionInputSchema.safeParse({ changes: [{ lineId: 'l1', addQuantity: 0.0005, newUnitPrice: null }] });
    expect(r.success).toBe(false);
  });
  it('rejects NaN and Infinity', () => {
    expect(
      quoteVersionInputSchema.safeParse({ changes: [{ lineId: 'l1', addQuantity: 0, newUnitPrice: Number.NaN }] }).success,
    ).toBe(false);
    expect(
      quoteVersionInputSchema.safeParse({ changes: [{ lineId: 'l1', addQuantity: Infinity, newUnitPrice: null }] })
        .success,
    ).toBe(false);
  });
  it('rejects quantity that overflows the column', () => {
    const r = quoteVersionInputSchema.safeParse({ changes: [{ lineId: 'l1', addQuantity: 1e10, newUnitPrice: null }] });
    expect(r.success).toBe(false);
  });
  it('rejects reason longer than 500', () => {
    expect(quoteVersionInputSchema.safeParse({ ...valid, reason: 'x'.repeat(501) }).success).toBe(false);
  });
});
