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
    const res = matchStatementRows([r], [cand('m1', '2026-01-10', -400)], [{ id: 'c1', checkNumber: '1234', amount: 500 }]);
    expect(res[r.key].kind).toBe('OWN_CHECK_NOT_FOUND');
  });

  it('importe ilegible o fecha ilegible: nuevo', () => {
    const r = row('2026-01-10', 1, { amount: null, problems: ['AMOUNT'] });
    expect(matchStatementRows([r], [cand('m1', '2026-01-10', 1)], [])[r.key].kind).toBe('NEW');
  });

  it('reenviar un resumen con dos comisiones iguales: ambas ya cargadas en otro resumen', () => {
    const r1 = row('2026-01-10', -15);
    const r2 = row('2026-01-10', -15);
    const res = matchStatementRows(
      [r1, r2],
      [cand('m1', '2026-01-10', -15, { statementId: 's' }), cand('m2', '2026-01-10', -15, { statementId: 's' })],
      []
    );
    expect(res[r1.key]).toMatchObject({ kind: 'ALREADY_IN_STATEMENT', movementId: 'm1' });
    expect(res[r2.key]).toMatchObject({ kind: 'ALREADY_IN_STATEMENT', movementId: 'm2' });
  });

  it('dos comisiones iguales contra dos movimientos iguales sin resumen: ambas ya registradas', () => {
    const r1 = row('2026-01-10', -15);
    const r2 = row('2026-01-10', -15);
    const res = matchStatementRows([r1, r2], [cand('m2', '2026-01-10', -15), cand('m1', '2026-01-10', -15)], []);
    expect(res[r1.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'm1' });
    expect(res[r2.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'm2' });
  });

  it('el resultado no depende del orden de los renglones', () => {
    const a = row('2026-01-10', 50);
    const b = row('2026-01-12', 50);
    const cands = [cand('m1', '2026-01-11', 50), cand('m2', '2026-01-09', 50)];
    const forward = matchStatementRows([a, b], cands, []);
    const backward = matchStatementRows([b, a], cands, []);
    expect(backward).toEqual(forward);
    expect(forward[b.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'm1' });
    expect(forward[a.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'm2' });
  });

  it('el resultado no depende del orden en un caso mixto', () => {
    const rs = [
      row('2026-01-10', 50),
      row('2026-01-10', 50),
      row('2026-01-20', -7),
      row('2026-01-21', -7),
      row('2026-02-01', 9),
    ];
    const cands = [
      cand('a', '2026-01-10', 50),
      cand('b', '2026-01-12', 50),
      cand('c', '2026-01-20', -7, { statementId: 's' }),
      cand('d', '2026-01-23', -7),
    ];
    expect(matchStatementRows([...rs].reverse(), cands, [])).toEqual(matchStatementRows(rs, cands, []));
  });

  it('los candidatos de un renglón ambiguo no se asignan a otro renglón', () => {
    const a = row('2026-01-10', 50);
    const b = row('2026-01-14', 50);
    const cands = [cand('m1', '2026-01-11', 50), cand('m2', '2026-01-09', 50)];
    const res = matchStatementRows([a, b], cands, []);
    expect(res[a.key]).toEqual({ kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] });
    // b solo cruza con los retenidos: también es ambiguo (como nuevo duplicaría el movimiento que se elija)
    expect(res[b.key]).toEqual({ kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] });
  });

  it('un renglón que solo cruza con uno de los retenidos ofrece ese', () => {
    const a = row('2026-01-10', 50);
    const b = row('2026-01-15', 50);
    const cands = [cand('m1', '2026-01-11', 50), cand('m2', '2026-01-09', 50)];
    const res = matchStatementRows([a, b], cands, []);
    expect(res[a.key]).toEqual({ kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] });
    expect(res[b.key]).toEqual({ kind: 'AMBIGUOUS', movementIds: ['m1'] });
  });

  it('un renglón con candidato libre propio no se vuelve ambiguo por los retenidos', () => {
    const a = row('2026-01-10', 50);
    const b = row('2026-01-20', 50);
    const cands = [cand('m1', '2026-01-11', 50), cand('m2', '2026-01-09', 50), cand('m3', '2026-01-20', 50)];
    const res = matchStatementRows([a, b], cands, []);
    expect(res[a.key]).toEqual({ kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] });
    expect(res[b.key]).toMatchObject({ kind: 'ALREADY_RECORDED', movementId: 'm3' });
  });

  it('un renglón sin relación con los retenidos sigue nuevo', () => {
    const a = row('2026-01-10', 50);
    const b = row('2026-01-10', 70);
    const res = matchStatementRows([a, b], [cand('m1', '2026-01-11', 50), cand('m2', '2026-01-09', 50)], []);
    expect(res[b.key]).toEqual({ kind: 'NEW' });
  });

  it('nunca hay ambiguo con menos de dos movimientos', () => {
    const a = row('2026-01-10', 50);
    const b = row('2026-01-12', 50);
    const res = matchStatementRows([a, b], [cand('m1', '2026-01-11', 50), cand('m2', '2026-01-09', 50)], []);
    for (const m of Object.values(res)) {
      if (m.kind === 'AMBIGUOUS') expect(m.movementIds.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('reenviar resumen con débito de cheque propio: ya cargado en otro resumen', () => {
    const r = row('2026-01-10', -500, { kind: 'CHECK_DEBIT', checkNumber: '1234' });
    const res = matchStatementRows(
      [r],
      [cand('m1', '2026-01-10', -500, { statementId: 's' })],
      [{ id: 'c1', checkNumber: '1234', amount: 500 }]
    );
    expect(res[r.key].kind).toBe('ALREADY_IN_STATEMENT');
  });

  it('dos débitos con el mismo cheque: solo uno lo toma', () => {
    const r1 = row('2026-01-10', -500, { kind: 'CHECK_DEBIT', checkNumber: '1234' });
    const r2 = row('2026-03-10', -500, { kind: 'CHECK_DEBIT', checkNumber: '1234' });
    const res = matchStatementRows([r1, r2], [], [{ id: 'c1', checkNumber: '1234', amount: 500 }]);
    expect([res[r1.key].kind, res[r2.key].kind].sort()).toEqual(['OWN_CHECK', 'OWN_CHECK_NOT_FOUND']);
  });

  it('débito de cheque con importe ilegible: nuevo', () => {
    const r = row('2026-01-10', 0, { kind: 'CHECK_DEBIT', checkNumber: '1234', amount: null, problems: ['AMOUNT'] });
    expect(matchStatementRows([r], [], [{ id: 'c1', checkNumber: '1234', amount: 500 }])[r.key].kind).toBe('NEW');
  });
});
