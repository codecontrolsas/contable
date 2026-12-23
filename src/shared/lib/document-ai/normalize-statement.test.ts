import { describe, expect, it } from 'vitest';
import type { RawStatementPage } from './statement-schema';

const { normalizeStatementPage } = await import('./normalize-statement');

const row = (over: Partial<RawStatementPage['rows'][number]> = {}): RawStatementPage['rows'][number] => ({
  date: '01/03/2026',
  description: 'TRANSFERENCIA RECIBIDA',
  reference: null,
  amount: '1.000,00',
  balance: null,
  counterpartyTaxId: null,
  checkNumber: null,
  kind: 'TRANSFER_IN',
  ...over,
});
const raw = (rows: RawStatementPage['rows'], over: Partial<RawStatementPage> = {}): RawStatementPage => ({
  bankName: null,
  accountNumber: null,
  cbu: null,
  periodFrom: null,
  periodTo: null,
  openingBalance: null,
  closingBalance: null,
  rows,
  ...over,
});
const amountOf = (text: string) => normalizeStatementPage(raw([row({ amount: text })]), 1).rows[0].amount;

describe('normalizeStatementPage', () => {
  it.each([
    ['1.234.567,89', 1234567.89],
    ['-1.234,56', -1234.56],
    ['1.234,56-', -1234.56],
    ['(1.234,56)', -1234.56],
  ])('importe %s → %s', (text, expected) => {
    expect(amountOf(text)).toBe(expected);
  });

  it('un importe ilegible queda en null', () => {
    expect(amountOf('abc')).toBeNull();
  });

  it('CUIT con guiones se normaliza', () => {
    const page = normalizeStatementPage(raw([row({ counterpartyTaxId: '30-11111111-8' })]), 1);
    expect(page.rows[0].counterpartyTaxId).toBe('30111111118');
    expect(normalizeStatementPage(raw([row({ counterpartyTaxId: '30-11111111-0' })]), 1).rows[0].counterpartyTaxId).toBeNull();
  });

  it('CBU queda solo con dígitos', () => {
    const page = normalizeStatementPage(raw([], { cbu: '0110 0599-40000012345678' }), 1);
    expect(page.header.cbu).toBe('0110059940000012345678');
  });

  it('numera los renglones dentro de la hoja', () => {
    const page = normalizeStatementPage(raw([row(), row({ description: 'B' }), row({ description: 'C' })]), 3);
    expect(page.page).toBe(3);
    expect(page.rows.map((r) => [r.page, r.line])).toEqual([[3, 0], [3, 1], [3, 2]]);
  });

  it('normaliza el encabezado y deja null lo vacío', () => {
    const page = normalizeStatementPage(
      raw([], { bankName: ' Banco X ', openingBalance: '1.000,00', closingBalance: '', accountNumber: '  ' }),
      1
    );
    expect(page.header).toMatchObject({
      bankName: 'Banco X',
      openingBalance: 1000,
      closingBalance: null,
      accountNumber: null,
      cbu: null,
    });
  });

  it('conserva la fecha como está impresa y el tipo', () => {
    const r = normalizeStatementPage(raw([row({ kind: 'FEE', checkNumber: ' 123 ', balance: '5,50' })]), 1).rows[0];
    expect(r).toMatchObject({ dateText: '01/03/2026', kind: 'FEE', checkNumber: '123', balance: 5.5 });
  });
});
