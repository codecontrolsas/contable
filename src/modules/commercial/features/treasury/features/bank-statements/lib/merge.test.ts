import { describe, expect, it } from 'vitest';
import type { ReadStatementPage, StatementRowRead } from '@/shared/lib/document-ai';
import { mergeStatementPages } from './merge';

const header = (o: Partial<ReadStatementPage['header']> = {}): ReadStatementPage['header'] => ({
  bankName: null,
  accountNumber: null,
  cbu: null,
  periodFrom: null,
  periodTo: null,
  openingBalance: null,
  closingBalance: null,
  ...o,
});

const row = (page: number, line: number, dateText: string, amount = 100): StatementRowRead => ({
  page,
  line,
  dateText,
  description: 'x',
  reference: null,
  amount,
  balance: null,
  counterpartyTaxId: null,
  checkNumber: null,
  kind: 'OTHER',
});

describe('mergeStatementPages', () => {
  it('renglones en orden de hoja y línea', () => {
    const merged = mergeStatementPages([
      { page: 2, header: header(), rows: [row(2, 1, '05/01/2026'), row(2, 0, '04/01/2026')] },
      { page: 1, header: header(), rows: [row(1, 0, '02/01/2026')] },
    ]);
    expect(merged.rows.map((r) => r.key)).toEqual(['p1-l0', 'p2-l0', 'p2-l1']);
    expect(merged.rows[0].date).toBe('2026-01-02');
    expect(merged.rows[0].problems).toEqual([]);
  });

  it('saldo inicial de la primera hoja y final de la última', () => {
    const merged = mergeStatementPages([
      { page: 1, header: header({ bankName: 'A', openingBalance: 10, closingBalance: 50, periodTo: '31/01/2026' }), rows: [] },
      { page: 2, header: header({ bankName: 'B', openingBalance: 99, closingBalance: 70, periodTo: '2026-01-31' }), rows: [] },
      { page: 3, header: header({ closingBalance: null }), rows: [] },
    ]);
    expect(merged.header.bankName).toBe('A');
    expect(merged.header.openingBalance).toBe(10);
    expect(merged.header.closingBalance).toBe(70);
    expect(merged.header.periodTo).toBe('2026-01-31');
  });

  it('resumen dic-ene: 28/12 es del año anterior y 03/01 del año del período', () => {
    const merged = mergeStatementPages([
      {
        page: 1,
        header: header({ periodFrom: '01/12/2025', periodTo: '31/01/2026' }),
        rows: [row(1, 0, '28/12'), row(1, 1, '03/01'), row(1, 2, '05/01/26'), row(1, 3, '06/01/2026')],
      },
    ]);
    expect(merged.rows.map((r) => r.date)).toEqual(['2025-12-28', '2026-01-03', '2026-01-05', '2026-01-06']);
    expect(merged.header.periodFrom).toBe('2025-12-01');
  });

  it('DD/MM sin período marca problema de fecha', () => {
    const merged = mergeStatementPages([{ page: 1, header: header(), rows: [row(1, 0, '28/12'), row(1, 1, 'basura')] }]);
    expect(merged.rows[0].date).toBeNull();
    expect(merged.rows[0].problems).toContain('DATE');
    expect(merged.rows[1].problems).toContain('DATE');
  });

  it('importe ilegible marca problema de importe', () => {
    const r = { ...row(1, 0, '02/01/2026'), amount: null };
    const merged = mergeStatementPages([{ page: 1, header: header(), rows: [r] }]);
    expect(merged.rows[0].problems).toEqual(['AMOUNT']);
  });
});
