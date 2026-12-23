import { describe, expect, it } from 'vitest';
import { checkStatementBalance } from './balance';

describe('checkStatementBalance', () => {
  it('cierra', () => {
    const r = checkStatementBalance({
      openingBalance: 100,
      closingBalance: 150.1,
      rows: [
        { amount: 100.2, balance: 200.2 },
        { amount: -50.1, balance: 150.1 },
      ],
    });
    expect(r).toEqual({ status: 'OK', difference: 0, firstBreakIndex: null });
  });

  it('no cierra: diferencia', () => {
    const r = checkStatementBalance({
      openingBalance: 100,
      closingBalance: 200,
      rows: [{ amount: 50, balance: null }],
    });
    expect(r.status).toBe('MISMATCH');
    expect(r.difference).toBe(50);
  });

  it('marca el primer renglón donde se rompe el saldo', () => {
    const r = checkStatementBalance({
      openingBalance: 0,
      closingBalance: 30,
      rows: [
        { amount: 10, balance: 10 },
        { amount: 10, balance: 25 },
        { amount: 10, balance: 30 },
      ],
    });
    expect(r.status).toBe('MISMATCH');
    expect(r.firstBreakIndex).toBe(1);
  });

  it('sin saldo final: incompleto', () => {
    const r = checkStatementBalance({ openingBalance: 0, closingBalance: null, rows: [{ amount: 1, balance: null }] });
    expect(r).toEqual({ status: 'INCOMPLETE', difference: null, firstBreakIndex: null });
  });

  it('un importe ilegible: incompleto', () => {
    const r = checkStatementBalance({ openingBalance: 0, closingBalance: 1, rows: [{ amount: null, balance: null }] });
    expect(r.status).toBe('INCOMPLETE');
  });
});
