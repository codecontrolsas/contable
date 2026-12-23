import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

const { buildRoundingLine, assertRoundingAccountReady, ROUNDING_ACCOUNT_MISSING_MESSAGE } = await import('./rounding');
const { createJournalEntryForPaymentOrder, createJournalEntryForReceipt } = await import('./index');

describe('buildRoundingLine', () => {
  it('OP con ajuste negativo (se pagó de más) va al debe', () => {
    expect(
      buildRoundingLine({ kind: 'PAYMENT_ORDER', adjustment: -0.08, accountId: 'r', documentNumber: 'OP-00001' })
    ).toEqual({ accountId: 'r', debit: 0.08, credit: 0, description: 'Ajuste por redondeo - OP-00001' });
  });

  it('OP con ajuste positivo va al haber', () => {
    expect(
      buildRoundingLine({ kind: 'PAYMENT_ORDER', adjustment: 0.92, accountId: 'r', documentNumber: 'OP-00001' })
    ).toMatchObject({ debit: 0, credit: 0.92 });
  });

  it('recibo con ajuste negativo va al haber', () => {
    expect(
      buildRoundingLine({ kind: 'RECEIPT', adjustment: -0.08, accountId: 'r', documentNumber: 'RC-00001' })
    ).toMatchObject({ debit: 0, credit: 0.08 });
  });

  it('recibo con ajuste positivo va al debe', () => {
    expect(
      buildRoundingLine({ kind: 'RECEIPT', adjustment: 0.92, accountId: 'r', documentNumber: 'RC-00001' })
    ).toMatchObject({ debit: 0.92, credit: 0 });
  });

  it('sin ajuste no genera línea', () => {
    expect(
      buildRoundingLine({ kind: 'RECEIPT', adjustment: 0, accountId: 'r', documentNumber: 'RC-00001' })
    ).toBeNull();
  });
});

describe('assertRoundingAccountReady', () => {
  const findSettings = vi.fn();
  const findCompany = vi.fn();
  const tx = { accountingSettings: { findUnique: findSettings }, company: { findUnique: findCompany } };
  const run = (adjustment: number, kind: 'PAYMENT_ORDER' | 'RECEIPT' = 'PAYMENT_ORDER') =>
    assertRoundingAccountReady({ companyId: 'c1', kind, adjustment }, tx as never);

  beforeEach(() => {
    findSettings.mockReset().mockResolvedValue({
      payablesAccountId: 'prov',
      receivablesAccountId: 'cli',
      roundingDifferencesAccountId: null,
    });
    findCompany.mockReset().mockResolvedValue({ activeModules: [] });
  });

  it('no hace nada con ajuste 0', async () => {
    await expect(run(0)).resolves.toBeUndefined();
    expect(findSettings).not.toHaveBeenCalled();
  });

  it('no exige cuenta si no hay configuración contable', async () => {
    findSettings.mockResolvedValue(null);
    await expect(run(0.08)).resolves.toBeUndefined();
  });

  it('no exige cuenta si el módulo Contabilidad está inactivo', async () => {
    findCompany.mockResolvedValue({ activeModules: ['commercial'] });
    await expect(run(0.08)).resolves.toBeUndefined();
  });

  it('no exige cuenta si falta la de Proveedores (OP)', async () => {
    findSettings.mockResolvedValue({ payablesAccountId: null, receivablesAccountId: 'cli', roundingDifferencesAccountId: null });
    await expect(run(0.08)).resolves.toBeUndefined();
  });

  it('no exige cuenta si falta la de Clientes (recibo)', async () => {
    findSettings.mockResolvedValue({ payablesAccountId: 'prov', receivablesAccountId: null, roundingDifferencesAccountId: null });
    await expect(run(0.08, 'RECEIPT')).resolves.toBeUndefined();
  });

  it('rechaza si el documento genera asiento y falta la cuenta de redondeo', async () => {
    await expect(run(-0.08)).rejects.toThrow(ROUNDING_ACCOUNT_MISSING_MESSAGE);
  });

  it('resuelve si la cuenta de redondeo está configurada', async () => {
    findSettings.mockResolvedValue({ payablesAccountId: 'prov', receivablesAccountId: 'cli', roundingDifferencesAccountId: 'red' });
    await expect(run(-0.08)).resolves.toBeUndefined();
  });
});

describe('asientos con ajuste por redondeo', () => {
  type EntryLine = { accountId: string; debit: unknown; credit: unknown };
  const settings = {
    payablesAccountId: 'prov',
    receivablesAccountId: 'cli',
    roundingDifferencesAccountId: 'red',
    lockedUntilDate: null,
    vatAccounts: [],
  };
  const createEntry = vi.fn();
  const findOrder = vi.fn();
  const findReceipt = vi.fn();
  const tx = {
    accountingSettings: { findUnique: vi.fn(async () => settings) },
    paymentOrder: { findUnique: findOrder },
    receipt: { findUnique: findReceipt },
    fiscalYear: { findFirst: vi.fn(async () => null) },
    accountingPeriod: { findFirst: vi.fn(async () => null) },
    journalEntry: { create: createEntry },
    $queryRaw: vi.fn(async () => [{ last_entry_number: 7 }]),
  };

  const lines = () =>
    (createEntry.mock.calls[0][0].data.lines.create as EntryLine[]).map((l) => ({
      accountId: l.accountId,
      debit: Number(l.debit),
      credit: Number(l.credit),
    }));
  const total = (key: 'debit' | 'credit') =>
    Math.round(lines().reduce((a, l) => a + l[key], 0) * 100) / 100;

  beforeEach(() => {
    createEntry.mockReset().mockResolvedValue({ id: 'e1' });
    findOrder.mockReset();
    findReceipt.mockReset();
  });

  it('OP de 86024.92 pagada con 86025: Debe Proveedores + Debe Redondeo = Haber Banco', async () => {
    findOrder.mockResolvedValue({
      supplierId: 's1',
      fullNumber: 'OP-00001',
      date: new Date('2026-12-01T12:00:00Z'),
      totalAmount: 86024.92,
      roundingAdjustment: -0.08,
      supplier: { businessName: 'Prov', tradeName: null },
      payments: [{ amount: 86025, cashRegisterId: null, bankAccountId: 'b1', cashRegister: null, bankAccount: { accountId: 'banco' } }],
      withholdings: [],
    });
    await createJournalEntryForPaymentOrder('o1', 'c1', tx as never);

    expect(lines()).toEqual([
      { accountId: 'prov', debit: 86024.92, credit: 0 },
      { accountId: 'banco', debit: 0, credit: 86025 },
      { accountId: 'red', debit: 0.08, credit: 0 },
    ]);
    expect(total('debit')).toBe(86025);
    expect(total('credit')).toBe(86025);
  });

  it('recibo de 86024.92 cobrado con 86025: Debe Banco = Haber Clientes + Haber Redondeo', async () => {
    findReceipt.mockResolvedValue({
      customerId: 'cu1',
      fullNumber: 'RC-00001',
      date: new Date('2026-12-01T12:00:00Z'),
      totalAmount: 86024.92,
      roundingAdjustment: -0.08,
      customer: { name: 'Cliente' },
      payments: [
        { amount: 86025, paymentMethod: 'TRANSFER', cashRegisterId: null, bankAccountId: 'b1', cashRegister: null, bankAccount: { accountId: 'banco' } },
      ],
      withholdings: [],
    });
    await createJournalEntryForReceipt('r1', 'c1', tx as never);

    expect(lines()).toEqual([
      { accountId: 'cli', debit: 0, credit: 86024.92 },
      { accountId: 'banco', debit: 86025, credit: 0 },
      { accountId: 'red', debit: 0, credit: 0.08 },
    ]);
    expect(total('debit')).toBe(86025);
    expect(total('credit')).toBe(86025);
  });
});
