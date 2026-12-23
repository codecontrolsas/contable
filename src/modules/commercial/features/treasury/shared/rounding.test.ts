import { describe, expect, it } from 'vitest';
import { computeRoundingAdjustmentCents, documentAdjustmentCents, toCents } from './rounding';

describe('toCents', () => {
  it('convierte strings y números a centavos', () => {
    expect(toCents('86024.92')).toBe(8602492);
    expect(toCents(10.5)).toBe(1050);
    expect(toCents('')).toBe(0);
  });
});

describe('computeRoundingAdjustmentCents', () => {
  const calc = (itemsCents: number, paymentsCents: number, withholdingsCents = 0) =>
    computeRoundingAdjustmentCents({ itemsCents, paymentsCents, withholdingsCents });

  it('pago redondeado hacia arriba: ajuste negativo', () => {
    expect(calc(8602492, 8602500)).toBe(-8);
  });

  it('pago redondeado hacia abajo: ajuste positivo', () => {
    expect(calc(8602492, 8602400)).toBe(92);
  });

  it('acepta exactamente $1 de diferencia en ambos sentidos', () => {
    expect(calc(10000, 9900)).toBe(100);
    expect(calc(10000, 10100)).toBe(-100);
  });

  it('rechaza más de $1 de diferencia', () => {
    expect(calc(10000, 9899)).toBeNull();
    expect(calc(10000, 10101)).toBeNull();
  });

  it('sumas en cero contra ítems no nulos devuelven la diferencia real (null si supera $1)', () => {
    expect(computeRoundingAdjustmentCents({ itemsCents: 10000, paymentsCents: 0, withholdingsCents: 0 })).toBeNull();
  });

  it('entradas no finitas devuelven null', () => {
    expect(calc(10000, NaN)).toBeNull();
  });

  it('suma retenciones a los pagos', () => {
    expect(calc(10000, 9000, 1000)).toBe(0);
  });
});

describe('documentAdjustmentCents', () => {
  it('suma pagos y retenciones en centavos', () => {
    expect(documentAdjustmentCents({ itemsTotal: 1234567.89, payments: [{ amount: '1234568' }], withholdings: [] })).toBe(-11);
  });

  it('un pago con monto vacío no muestra ajuste 0', () => {
    expect(documentAdjustmentCents({ itemsTotal: 100, payments: [{ amount: '' }], withholdings: [] })).toBeNull();
  });

  it('un monto no numérico (coma decimal) devuelve null', () => {
    expect(documentAdjustmentCents({ itemsTotal: 100, payments: [{ amount: '1,5' }], withholdings: [] })).toBeNull();
  });

  it('sin pagos ni retenciones devuelve 0', () => {
    expect(documentAdjustmentCents({ itemsTotal: 500, payments: [], withholdings: [] })).toBe(0);
  });
});
