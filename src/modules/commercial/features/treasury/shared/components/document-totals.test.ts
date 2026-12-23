import { describe, expect, it } from 'vitest';
import { canSubmitTotals } from './document-totals';

describe('canSubmitTotals', () => {
  it('permite guardar sin pagos ni retenciones', () => {
    expect(canSubmitTotals({ hasPayments: false, hasWithholdings: false, adjustmentCents: 0 })).toBe(true);
  });

  it('permite guardar con un ajuste por redondeo dentro de la tolerancia', () => {
    expect(canSubmitTotals({ hasPayments: true, hasWithholdings: false, adjustmentCents: -8 })).toBe(true);
  });

  it('permite guardar con diferencia cero', () => {
    expect(canSubmitTotals({ hasPayments: true, hasWithholdings: true, adjustmentCents: 0 })).toBe(true);
  });

  it('bloquea cuando la diferencia supera la tolerancia', () => {
    expect(canSubmitTotals({ hasPayments: true, hasWithholdings: false, adjustmentCents: null })).toBe(false);
    expect(canSubmitTotals({ hasPayments: false, hasWithholdings: true, adjustmentCents: null })).toBe(false);
  });
});
