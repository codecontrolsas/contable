import { describe, expect, it } from 'vitest';
import type { MergedStatementRow } from './types';
import { matchStatementRows, type MatchCandidate } from './match';

let n = 0;
const row = (date: string, amount: number, o: Partial<MergedStatementRow> = {}): MergedStatementRow => {
  n += 1;
  return {
    key: `p1-l${n}`,
    page: 1,
    line: n,
    date,
    description: 'x',
    reference: null,
    amount,
    balance: null,
    counterpartyTaxId: null,
    checkNumber: null,
    kind: 'OTHER',
    problems: [],
    ...o,
  };
};
const cand = (id: string, date: string, amount: number, o: Partial<MatchCandidate> = {}): MatchCandidate => ({
  id,
  date,
  amount,
  reference: null,
  statementId: null,
  label: id,
  ...o,
});

describe('matchStatementRows', () => {
  it('mismo importe a 3 días: ya registrado', () => {
    const r = row('2026-01-10', -100);
    expect(matchStatementRows([r], [cand('m1', '2026-01-13', -100)], [])[r.key]).toEqual({
      kind: 'ALREADY_RECORDED',
      movementId: 'm1',
      label: 'm1',
    });
  });

  it('a 6 días: nuevo', () => {
    const r = row('2026-01-10', -100);
    expect(matchStatementRows([r], [cand('m1', '2026-01-16', -100)], [])[r.key].kind).toBe('NEW');
  });

  it('sentido contrario: nuevo', () => {
    const r = row('2026-01-10', -100);
    expect(matchStatementRows([r], [cand('m1', '2026-01-10', 100)], [])[r.key].kind).toBe('NEW');
  });

  it('gana la fecha más cercana', () => {
    const r = row('2026-01-10', 50);
    const res = matchStatementRows([r], [cand('lejos', '2026-01-14', 50), cand('cerca', '2026-01-11', 50)], []);
    expect(res[r.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'cerca' });
  });

  it('la referencia desempata', () => {
    const r = row('2026-01-10', 50, { reference: 'REF-2' });
    const res = matchStatementRows(
      [r],
      [cand('a', '2026-01-11', 50, { reference: 'REF-1' }), cand('b', '2026-01-09', 50, { reference: 'ref-2' })],
      []
    );
    expect(res[r.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'b' });
  });

  it('dos candidatos igual de buenos: ambiguo', () => {
    const r = row('2026-01-10', 50);
    const res = matchStatementRows([r], [cand('a', '2026-01-11', 50), cand('b', '2026-01-09', 50)], []);
    expect(res[r.key]).toEqual({ kind: 'AMBIGUOUS', movementIds: ['a', 'b'] });
  });

  it('uno a uno: dos comisiones iguales contra una cargada dejan una nueva', () => {
    const r1 = row('2026-01-10', -15);
    const r2 = row('2026-01-10', -15);
    const res = matchStatementRows([r1, r2], [cand('m1', '2026-01-10', -15)], []);
    const kinds = [res[r1.key].kind, res[r2.key].kind].sort();
    expect(kinds).toEqual(['ALREADY_RECORDED', 'NEW']);
  });

  it('subir el mismo resumen de nuevo: todo ya cargado en otro resumen', () => {
    const r1 = row('2026-01-10', -15);
    const r2 = row('2026-01-11', 200);
    const res = matchStatementRows(
      [r1, r2],
      [cand('m1', '2026-01-10', -15, { statementId: 's1' }), cand('m2', '2026-01-11', 200, { statementId: 's1' })],
      []
    );
    expect(res[r1.key].kind).toBe('ALREADY_IN_STATEMENT');
    expect(res[r2.key].kind).toBe('ALREADY_IN_STATEMENT');
  });

  it('débito de cheque propio por número sin ventana de días', () => {
    const r = row('2026-01-10', -500, { kind: 'CHECK_DEBIT', checkNumber: '0001234' });
    const res = matchStatementRows([r], [], [{ id: 'c1', checkNumber: '1234', amount: 500 }]);
    expect(res[r.key]).toEqual({ kind: 'OWN_CHECK', checkId: 'c1' });
  });

  it('cheque propio no encontrado', () => {
    const r = row('2026-01-10', -500, { kind: 'CHECK_DEBIT', checkNumber: '999' });
    const res = matchStatementRows([r], [cand('m1', '2026-01-10', -500)], [{ id: 'c1', checkNumber: '1234', amount: 500 }]);
    expect(res[r.key].kind).toBe('OWN_CHECK_NOT_FOUND');
  });

  it('importe ilegible o fecha ilegible: nuevo', () => {
    const r = row('2026-01-10', 1, { amount: null, problems: ['AMOUNT'] });
    expect(matchStatementRows([r], [cand('m1', '2026-01-10', 1)], [])[r.key].kind).toBe('NEW');
  });
});
