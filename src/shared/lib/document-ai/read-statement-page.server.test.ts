import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RawStatementPage } from './statement-schema';

vi.mock('server-only', () => ({}));
const extract = vi.hoisted(() => vi.fn());
vi.mock('./extract.server', () => ({ extractStructured: extract }));

const { readStatementPage } = await import('./read-statement-page.server');

const twoPages = readFileSync(resolve(__dirname, '__fixtures__', 'resumen-dos-hojas.pdf'));
const config = { provider: 'anthropic' as const, model: 'claude-opus-5-5', apiKey: 'clave-claude' };
const raw: RawStatementPage = {
  bankName: 'Banco X',
  accountNumber: null,
  cbu: null,
  periodFrom: null,
  periodTo: null,
  openingBalance: null,
  closingBalance: null,
  rows: [
    {
      date: '01/03/2026',
      description: 'COMISION',
      reference: null,
      amount: '-250,00',
      balance: null,
      counterpartyTaxId: null,
      checkNumber: null,
      kind: 'FEE',
    },
  ],
};

afterEach(() => extract.mockReset());

describe('readStatementPage', () => {
  it('pide la hoja 2 de 4 después del documento', async () => {
    extract.mockResolvedValue(raw);
    const result = await readStatementPage(twoPages, { index: 1, total: 4 }, config);
    const args = extract.mock.calls[0][0];
    expect(args.requestText).toContain('hoja 2 de 4');
    expect(args.maxTokens).toBe(32_000);
    expect(result).toMatchObject({ page: 2, header: { bankName: 'Banco X' } });
    expect(result.rows[0]).toMatchObject({ page: 2, line: 0, amount: -250, kind: 'FEE' });
  });

  it('las instrucciones de sistema son iguales en todas las hojas', async () => {
    extract.mockResolvedValue(raw);
    await readStatementPage(twoPages, { index: 0, total: 3 }, config);
    await readStatementPage(twoPages, { index: 2, total: 3 }, config);
    expect(extract.mock.calls[0][0].instructions).toBe(extract.mock.calls[1][0].instructions);
    expect(extract.mock.calls[0][0].requestText).not.toBe(extract.mock.calls[1][0].requestText);
  });

  it('activa la caché del documento', async () => {
    extract.mockResolvedValue(raw);
    await readStatementPage(twoPages, { index: 0, total: 2 }, config);
    expect(extract.mock.calls[0][0]).toMatchObject({
      cacheDocument: true,
      input: { kind: 'pdf' },
      fillMissing: expect.any(Function),
    });
  });

  it('hoja sin renglones no es error', async () => {
    extract.mockResolvedValue({ ...raw, rows: [] });
    await expect(readStatementPage(twoPages, { index: 0, total: 2 }, config)).resolves.toMatchObject({
      page: 1,
      rows: [],
    });
  });
});
