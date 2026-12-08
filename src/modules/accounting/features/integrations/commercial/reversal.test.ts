import { describe, expect, it } from 'vitest';
import { buildReversalLines, type ReversibleLine } from './reversal';

const baseLine: ReversibleLine = {
  accountId: 'cuenta',
  debit: 0,
  credit: 0,
  description: null,
  customerId: null,
  supplierId: null,
  costCenterId: null,
  currency: 'ARS',
  originalAmount: null,
  exchangeRate: null,
};

describe('buildReversalLines', () => {
  it('invierte debe y haber de cada línea', () => {
    const result = buildReversalLines(
      [
        { ...baseLine, accountId: 'caja', debit: 1000, description: 'Cobro en efectivo - R-00001' },
        { ...baseLine, accountId: 'deudores', credit: 1000, customerId: 'cliente-1' },
      ],
      'Anulación de recibo R-00001'
    );

    expect(result).toEqual([
      expect.objectContaining({ accountId: 'caja', debit: 0, credit: 1000, description: 'Cobro en efectivo - R-00001' }),
      expect.objectContaining({ accountId: 'deudores', debit: 1000, credit: 0, customerId: 'cliente-1' }),
    ]);
  });

  it('el contraasiento queda balanceado', () => {
    const result = buildReversalLines(
      [
        { ...baseLine, debit: 800 },
        { ...baseLine, debit: 200 },
        { ...baseLine, credit: 1000 },
      ],
      'x'
    );
    const debit = result.reduce((s, l) => s + l.debit, 0);
    const credit = result.reduce((s, l) => s + l.credit, 0);
    expect(debit).toBe(credit);
  });

  it('usa la descripción por defecto si la línea no tiene y conserva la moneda', () => {
    const [line] = buildReversalLines(
      [{ ...baseLine, debit: 10, currency: 'USD', originalAmount: 10, exchangeRate: 1000 }],
      'Anulación'
    );
    expect(line.description).toBe('Anulación');
    expect(line).toMatchObject({ currency: 'USD', originalAmount: 10, exchangeRate: 1000 });
    expect(line.customerId).toBeUndefined();
  });
});
