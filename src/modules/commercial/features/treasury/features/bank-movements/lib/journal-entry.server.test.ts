import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/shared/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createJournalEntryForBankMovement, type BankMovementEntryInput } from './journal-entry.server';

type Tx = Parameters<typeof createJournalEntryForBankMovement>[1];

const baseInput: BankMovementEntryInput = {
  companyId: 'company-1',
  date: new Date('2026-12-10T00:00:00.000Z'),
  description: 'Pago proveedor',
  amount: 1500,
  isIncome: false,
  bankAccountId: 'acc-bank',
  counterpartAccountId: 'acc-other',
  bankName: 'Banco X',
  accountNumber: '123',
};

function makeTx(settings: { lastEntryNumber: number } | null) {
  const journalEntryCreate = vi.fn().mockResolvedValue({ id: 'entry-1' });
  const settingsUpdate = vi.fn().mockResolvedValue({});
  const tx = {
    accountingSettings: {
      findUnique: vi.fn().mockResolvedValue(settings),
      update: settingsUpdate,
    },
    journalEntry: { create: journalEntryCreate },
  };
  return { tx: tx as unknown as Tx, journalEntryCreate, settingsUpdate };
}

type CreatedLine = { accountId: string; debit: { toNumber(): number }; credit: { toNumber(): number } };
function linesOf(create: ReturnType<typeof vi.fn>): CreatedLine[] {
  return create.mock.calls[0][0].data.lines.create;
}

describe('createJournalEntryForBankMovement', () => {
  it('devuelve id y número del asiento creado', async () => {
    const { tx, settingsUpdate } = makeTx({ lastEntryNumber: 41 });
    const result = await createJournalEntryForBankMovement(baseInput, tx);
    expect(result).toEqual({ id: 'entry-1', number: 42 });
    expect(settingsUpdate).toHaveBeenCalledWith({
      where: { companyId: 'company-1' },
      data: { lastEntryNumber: 42 },
    });
  });

  it('egreso: debe contrapartida, haber banco', async () => {
    const { tx, journalEntryCreate } = makeTx({ lastEntryNumber: 0 });
    await createJournalEntryForBankMovement(baseInput, tx);
    const [first, second] = linesOf(journalEntryCreate);
    expect(first.accountId).toBe('acc-other');
    expect(first.debit.toNumber()).toBe(1500);
    expect(second.accountId).toBe('acc-bank');
    expect(second.credit.toNumber()).toBe(1500);
  });

  it('ingreso: debe banco, haber contrapartida', async () => {
    const { tx, journalEntryCreate } = makeTx({ lastEntryNumber: 0 });
    await createJournalEntryForBankMovement({ ...baseInput, isIncome: true }, tx);
    const [first, second] = linesOf(journalEntryCreate);
    expect(first.accountId).toBe('acc-bank');
    expect(first.debit.toNumber()).toBe(1500);
    expect(second.accountId).toBe('acc-other');
    expect(second.credit.toNumber()).toBe(1500);
  });

  it('sin configuración contable devuelve null y no crea asiento', async () => {
    const { tx, journalEntryCreate, settingsUpdate } = makeTx(null);
    const result = await createJournalEntryForBankMovement(baseInput, tx);
    expect(result).toBeNull();
    expect(journalEntryCreate).not.toHaveBeenCalled();
    expect(settingsUpdate).not.toHaveBeenCalled();
  });
});
