import { describe, expect, it } from 'vitest';
import { buildPieSlices, signedVoucherAmount, withShare } from './share';

const item = (name: string, total: number) => ({ name, total });

describe('signedVoucherAmount', () => {
  it('resta las notas de crédito', () => {
    expect(signedVoucherAmount('NOTA_CREDITO_A', 100)).toBe(-100);
    expect(signedVoucherAmount('NOTA_CREDITO_B', 100)).toBe(-100);
    expect(signedVoucherAmount('NOTA_CREDITO_C', 100)).toBe(-100);
  });

  it('una nota de crédito en cero da 0 y no -0, que se mostraría como "-$ 0,00"', () => {
    expect(signedVoucherAmount('NOTA_CREDITO_A', 0)).toBe(0);
  });

  it('suma facturas y notas de débito', () => {
    expect(signedVoucherAmount('FACTURA_A', 100)).toBe(100);
    expect(signedVoucherAmount('NOTA_DEBITO_A', 100)).toBe(100);
  });
});

describe('withShare', () => {
  it('calcula el porcentaje de cada uno sobre el total', () => {
    expect(withShare([item('A', 75), item('B', 25)]).map((i) => i.share)).toEqual([75, 25]);
  });

  it('deja sin porcentaje a quien tiene más notas de crédito que facturas', () => {
    const result = withShare([item('A', 80), item('B', 20), item('C', -50)]);
    expect(result.map((i) => i.share)).toEqual([80, 20, null]);
  });

  it('no divide por cero cuando no hay montos', () => {
    expect(withShare([item('A', 0)])[0].share).toBeNull();
    expect(withShare([])).toEqual([]);
  });
});

describe('buildPieSlices', () => {
  it('ordena de mayor a menor', () => {
    const slices = buildPieSlices([item('A', 10), item('B', 60), item('C', 30)], 5);
    expect(slices.map((s) => s.name)).toEqual(['B', 'C', 'A']);
  });

  it('agrupa en Otros a partir del máximo', () => {
    const slices = buildPieSlices(
      [item('A', 40), item('B', 30), item('C', 15), item('D', 10), item('E', 5)],
      2
    );
    expect(slices).toEqual([
      { name: 'A', total: 40, share: 40, groupedCount: 0 },
      { name: 'B', total: 30, share: 30, groupedCount: 0 },
      { name: 'Otros', total: 30, share: 30, groupedCount: 3 },
    ]);
  });

  it('muestra el nombre cuando en Otros quedaría uno solo', () => {
    const slices = buildPieSlices([item('A', 50), item('B', 30), item('C', 20)], 2);
    expect(slices.map((s) => s.name)).toEqual(['A', 'B', 'C']);
  });

  it('omite a quienes no tienen monto positivo', () => {
    const slices = buildPieSlices([item('A', 100), item('B', 0), item('C', -20)], 5);
    expect(slices.map((s) => s.name)).toEqual(['A']);
  });
});
