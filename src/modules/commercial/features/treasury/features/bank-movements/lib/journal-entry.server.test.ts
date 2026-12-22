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

function makeTx(settings: { lastEntryNumber: number; lockedUntilDate?: Date | null } | null) {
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
  it('período cerrado: no crea asiento', async () => {
    const { tx, journalEntryCreate, settingsUpdate } = makeTx({
      lastEntryNumber: 5,
      lockedUntilDate: new Date('2026-12-10T23:00:00.000Z'),
    });
    await expect(createJournalEntryForBankMovement(baseInput, tx)).rejects.toThrow(
      'El período está cerrado hasta el 10/12/2026: no se puede generar el asiento del movimiento'
    );
    expect(journalEntryCreate).not.toHaveBeenCalled();
    expect(settingsUpdate).not.toHaveBeenCalled();
  });

  it('período abierto: crea el asiento', async () => {
    const { tx } = makeTx({ lastEntryNumber: 5, lockedUntilDate: new Date('2026-12-09T00:00:00.000Z') });
    expect(await createJournalEntryForBankMovement(baseInput, tx)).toEqual({ id: 'entry-1', number: 6 });
  });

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
