import { describe, expect, it } from 'vitest';

import type { AmbiguousOption, StatementReview, ReviewRow } from '../review.server';
import { buildApplyInput, defaultRowEdits, isRowLocked, summarizeApply, type RowEdit } from './build-apply-input';

const row = (overrides: Partial<ReviewRow> & { key: string }): ReviewRow => ({
  page: 1,
  line: 0,
  date: '2026-11-05',
  description: 'MOVIMIENTO',
  reference: null,
  amount: -100,
  balance: null,
  counterpartyTaxId: null,
  checkNumber: null,
  kind: 'OTHER',
  problems: [],
  match: { kind: 'NEW' },
  destination: 'NONE',
  movementType: 'WITHDRAWAL',
  suggestedAccountId: null,
  suggestedPartyId: null,
  ...overrides,
});

const option = (movementId: string): AmbiguousOption => ({ movementId, label: movementId, date: '2026-11-05', amount: -100 });

const review = (
  rows: ReviewRow[],
  status: 'OK' | 'MISMATCH' = 'OK',
  ambiguousOptions: StatementReview['ambiguousOptions'] = {}
): StatementReview => ({
  statement: {
    header: {
      bankName: 'Galicia',
      accountNumber: null,
      cbu: null,
      periodFrom: '2026-11-01',
      periodTo: '2026-11-30',
      openingBalance: 1000,
      closingBalance: 900,
    },
    rows,
  },
  balance: { status, difference: 0, firstBreakIndex: null },
  accountMismatch: false,
  rows,
  ambiguousOptions,
});

const build = (r: StatementReview, edits: Record<string, RowEdit>, balanceConfirmed = false) =>
  buildApplyInput({ review: r, edits, bankAccountId: 'b1', uploadKey: 'k', fileName: 'r.pdf', balanceConfirmed });

describe('buildApplyInput', () => {
  it('omitidos y ya cargados van como SKIP', () => {
    const rows = [
      row({ key: 'p1-l0' }),
      row({ key: 'p1-l1', match: { kind: 'ALREADY_IN_STATEMENT', movementId: 'm9', label: 'x' } }),
      row({ key: 'p1-l2' }),
    ];
    const r = review(rows);
    const edits = defaultRowEdits(r);
    edits['p1-l2'] = { ...edits['p1-l2'], checked: false };
    const input = build(r, edits);
    expect(input.rows.map((x) => x.action.kind)).toEqual(['NEW', 'SKIP', 'SKIP']);
    // Van todos los renglones, no solo los tildados.
    expect(input.rows).toHaveLength(3);
    expect(input.header).toEqual({
      periodFrom: '2026-11-01',
      periodTo: '2026-11-30',
      openingBalance: 1000,
      closingBalance: 900,
    });
    expect(input).toMatchObject({ bankAccountId: 'b1', uploadKey: 'k', fileName: 'r.pdf', balanceConfirmed: false });
  });

  it('ambiguo elegido va como LINK; sin elegir, como SKIP', () => {
    const options = [option('m1'), option('m2')];
    const r = review(
      [
        row({ key: 'a', match: { kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] } }),
        row({ key: 'b', match: { kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] } }),
      ],
      'OK',
      { a: options, b: options }
    );
    const edits = defaultRowEdits(r);
    expect(edits.a.checked).toBe(false);
    edits.a = { ...edits.a, checked: true, chosenMovementId: 'm2' };
    const input = build(r, edits);
    expect(input.rows[0].action).toEqual({ kind: 'LINK', movementId: 'm2' });
    expect(input.rows[1].action).toEqual({ kind: 'SKIP' });
  });

  it('ambiguo sin opciones libres (todas en otro resumen): bloqueado y SKIP aunque se tilde', () => {
    const ambiguous = row({ key: 'a', match: { kind: 'AMBIGUOUS', movementIds: ['m1', 'm2'] } });
    const r = review([ambiguous], 'OK', { a: [] });
    expect(isRowLocked(ambiguous, [])).toBe(true);
    expect(isRowLocked(ambiguous, [option('m1')])).toBe(false);
    const edits = defaultRowEdits(r);
    expect(edits.a.checked).toBe(false);
    const input = build(r, { a: { ...edits.a, checked: true, chosenMovementId: 'm1' } });
    expect(input.rows[0].action).toEqual({ kind: 'SKIP' });
  });

  it('con problema va como SKIP', () => {
    const r = review([row({ key: 'p', date: null, problems: ['DATE'] }), row({ key: 'q', amount: null, problems: ['AMOUNT'] })]);
    const edits = defaultRowEdits(r);
    expect(edits.p.checked).toBe(false);
    const input = build(r, { ...edits, p: { ...edits.p, checked: true }, q: { ...edits.q, checked: true } });
    expect(input.rows.map((x) => x.action.kind)).toEqual(['SKIP', 'SKIP']);
  });

  it('ya registrado y cheque propio van con su vínculo', () => {
    const r = review([
      row({ key: 'a', match: { kind: 'ALREADY_RECORDED', movementId: 'm1', label: 'OP 1' } }),
      row({ key: 'b', match: { kind: 'OWN_CHECK', checkId: 'c1' } }),
    ]);
    const input = build(r, defaultRowEdits(r));
    expect(input.rows.map((x) => x.action)).toEqual([
      { kind: 'LINK', movementId: 'm1' },
      { kind: 'OWN_CHECK', checkId: 'c1' },
    ]);
  });

  it('nuevo lleva tipo, destino y cuenta solo si el destino es cuenta', () => {
    const r = review([
      row({ key: 'a', destination: 'ACCOUNT', movementType: 'FEE', suggestedAccountId: 'acc1' }),
      row({ key: 'b', destination: 'PAYMENT_ORDER', suggestedAccountId: 'acc1', match: { kind: 'OWN_CHECK_NOT_FOUND' } }),
    ]);
    const input = build(r, defaultRowEdits(r), true);
    expect(input.rows[0].action).toEqual({ kind: 'NEW', type: 'FEE', destination: 'ACCOUNT', accountId: 'acc1' });
    expect(input.rows[1].action).toEqual({ kind: 'NEW', type: 'WITHDRAWAL', destination: 'PAYMENT_ORDER', accountId: null });
    expect(input.balanceConfirmed).toBe(true);
  });
});

describe('summarizeApply', () => {
  it('cuenta conciliados y nuevos', () => {
    const r = review([
      row({ key: 'a', match: { kind: 'ALREADY_RECORDED', movementId: 'm1', label: 'x' } }),
      row({ key: 'b' }),
      row({ key: 'c' }),
    ]);
    const edits = defaultRowEdits(r);
    edits.c = { ...edits.c, checked: false };
    expect(summarizeApply(build(r, edits).rows)).toEqual({ reconciled: 1, created: 1 });
  });
});
