import { describe, expect, it } from 'vitest';
import { fillMissingRawStatementFields, rawStatementPageSchema } from './statement-schema';

const row = { date: '01/03/2026', description: 'X', amount: '1,00', kind: 'FEE' };
const valid = (output: unknown) => rawStatementPageSchema.safeParse(fillMissingRawStatementFields(output)).success;

describe('fillMissingRawStatementFields', () => {
  it('completa con null lo opcional del encabezado y de los renglones', () => {
    expect(valid({ rows: [row] })).toBe(true);
  });

  it('hoja sin renglones no es error', () => {
    expect(valid({ rows: [] })).toBe(true);
  });

  it('respuesta sin rows es error', () => {
    expect(valid({ bankName: 'Banco X' })).toBe(false);
    expect(valid({ rows: 'basura' })).toBe(false);
  });

  it('renglón sin kind es error', () => {
    const withoutKind: Partial<typeof row> = { ...row };
    delete withoutKind.kind;
    expect(valid({ rows: [withoutKind] })).toBe(false);
  });
});
