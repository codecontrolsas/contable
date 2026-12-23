import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: async () => 'co' }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: async () => 'u1' }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));

const db = vi.hoisted(() => ({
  account: { findFirst: vi.fn() },
  bankAccount: { findFirst: vi.fn() },
  bankMovement: { updateMany: vi.fn() },
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { ...db, $transaction: async (fn: (tx: unknown) => unknown) => fn(db) },
}));

const loadUsage = vi.hoisted(() => vi.fn());
vi.mock('../../shared/bank-movement-usage/usage.server', () => ({
  loadMovementUsage: (...a: unknown[]) => loadUsage(...a),
}));
const createEntry = vi.hoisted(() => vi.fn());
vi.mock('./lib/journal-entry.server', () => ({
  createJournalEntryForBankMovement: (...a: unknown[]) => createEntry(...a),
}));

const { assignBankMovementAccount } = await import('./actions.server');

function usage(overrides: Record<string, unknown> = {}) {
  return {
    id: 'm1',
    bankAccountId: 'cta',
    amount: new Prisma.Decimal('1500'),
    date: new Date('2026-12-10'),
    description: 'Anticipo',
    type: 'WITHDRAWAL',
    currency: 'ARS',
    paymentOrderId: null,
    receiptId: null,
    hasCheck: false,
    reservedBy: null,
    journalEntry: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  loadUsage.mockResolvedValue(usage());
  db.account.findFirst.mockResolvedValue({ id: 'acc' });
  db.bankAccount.findFirst.mockResolvedValue({ accountId: 'bank-acc', bankName: 'Galicia', accountNumber: '123' });
  db.bankMovement.updateMany.mockResolvedValue({ count: 1 });
  createEntry.mockResolvedValue({ id: 'je1', number: 42 });
});

describe('assignBankMovementAccount', () => {
  it('asigna cuenta, crea asiento con la fecha del movimiento y limpia pendiente', async () => {
    const r = await assignBankMovementAccount('m1', 'acc');
    expect(r).toEqual({ ok: true, data: { entryNumber: 42 } });
    expect(createEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'co',
        date: new Date('2026-12-10'),
        amount: 1500,
        isIncome: false,
        bankAccountId: 'bank-acc',
        counterpartAccountId: 'acc',
      }),
      db
    );
    expect(db.bankMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { journalEntryId: 'je1', pendingDocument: null } })
    );
  });

  it('un depósito es ingreso', async () => {
    loadUsage.mockResolvedValue(usage({ type: 'DEPOSIT' }));
    await assignBankMovementAccount('m1', 'acc');
    expect(createEntry).toHaveBeenCalledWith(expect.objectContaining({ isIncome: true }), db);
  });

  it('movimiento con asiento propio: rechaza', async () => {
    loadUsage.mockResolvedValue(usage({ journalEntry: { id: 'j', number: 7, status: 'POSTED' } }));
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'El movimiento ya tiene asiento propio',
    });
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('movimiento vinculado a documento: rechaza', async () => {
    loadUsage.mockResolvedValue(usage({ paymentOrderId: 'op1' }));
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'El movimiento ya está vinculado a un documento',
    });
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('cuenta bancaria sin cuenta contable: mensaje', async () => {
    db.bankAccount.findFirst.mockResolvedValue({ accountId: null, bankName: 'G', accountNumber: '1' });
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'La cuenta bancaria no tiene cuenta contable asociada',
    });
  });

  it('cuenta contable de otra empresa: rechaza', async () => {
    db.account.findFirst.mockResolvedValue(null);
    const r = await assignBankMovementAccount('m1', 'otra');
    expect(r.ok).toBe(false);
    expect(db.account.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'otra', companyId: 'co', isActive: true } })
    );
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('comisión sin asiento: asigna cuenta', async () => {
    loadUsage.mockResolvedValue(usage({ type: 'FEE' }));
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({ ok: true, data: { entryNumber: 42 } });
    expect(createEntry).toHaveBeenCalledWith(expect.objectContaining({ isIncome: false }), db);
  });

  it('movimiento reservado por un borrador: rechaza', async () => {
    loadUsage.mockResolvedValue(usage({ reservedBy: { paymentId: 'p1', fullNumber: 'OP-0001-00000007' } }));
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'El movimiento está reservado por OP-0001-00000007 (borrador)',
    });
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('movimiento de cheque: rechaza', async () => {
    loadUsage.mockResolvedValue(usage({ hasCheck: true }));
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'El movimiento es de un cheque: se gestiona desde Cheques',
    });
  });

  it('período cerrado: mensaje y nada cambia', async () => {
    const { UserFacingError } = await import('@/shared/utils/action-result');
    createEntry.mockRejectedValue(
      new UserFacingError('El período está cerrado hasta el 10/12/2026: no se puede generar el asiento del movimiento')
    );
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'El período está cerrado hasta el 10/12/2026: no se puede generar el asiento del movimiento',
    });
    expect(db.bankMovement.updateMany).not.toHaveBeenCalled();
  });

  it('sin configuración contable: mensaje', async () => {
    createEntry.mockResolvedValue(null);
    expect(await assignBankMovementAccount('m1', 'acc')).toEqual({
      ok: false,
      error: 'Falta la configuración contable de la empresa',
    });
  });
});
