import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: async () => 'co' }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: async () => 'u1' }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));

const db = vi.hoisted(() => ({
  account: { findMany: vi.fn() },
  bankAccount: { findFirst: vi.fn(), update: vi.fn() },
  bankMovement: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  cashRegister: { findFirst: vi.fn() },
  cashMovement: { create: vi.fn() },
  cashRegisterSession: { update: vi.fn() },
  accountingSettings: { findUnique: vi.fn(), update: vi.fn() },
  journalEntry: { create: vi.fn() },
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { ...db, $transaction: async (fn: (tx: unknown) => unknown) => fn(db) },
}));

const { createBankTransfer, getAccountsForBankMovement, unlinkBankMovementFromDocument } = await import(
  './actions.server'
);

const SOURCE = '11111111-1111-4111-8111-111111111111';
const DEST = '22222222-2222-4222-8222-222222222222';
const CASH = '33333333-3333-4333-8333-333333333333';

const account = (id: string) => ({
  id,
  bankName: 'Galicia',
  accountNumber: id.slice(0, 4),
  balance: new Prisma.Decimal('10000'),
  accountId: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.accountingSettings.findUnique.mockResolvedValue(null);
});

describe('createBankTransfer', () => {
  const base = { amount: '500', date: new Date('2026-12-10T03:00:00Z'), description: 'Fondeo', reference: null };

  it('banco a banco: las dos patas quedan marcadas como transferencia entre cuentas propias', async () => {
    db.bankAccount.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => account(where.id));
    await createBankTransfer({
      ...base,
      sourceBankAccountId: SOURCE,
      destinationType: 'BANK',
      destinationBankAccountId: DEST,
      destinationCashRegisterId: null,
    });
    expect(db.bankMovement.create).toHaveBeenCalledTimes(2);
    for (const [args] of db.bankMovement.create.mock.calls) {
      expect(args.data.internalTransfer).toBe(true);
    }
  });

  it('banco a caja: el egreso del banco queda marcado como transferencia entre cuentas propias', async () => {
    db.bankAccount.findFirst.mockResolvedValue(account(SOURCE));
    db.cashRegister.findFirst.mockResolvedValue({
      id: CASH,
      code: 'C1',
      name: 'Caja',
      accountId: null,
      sessions: [{ id: 's1', expectedBalance: new Prisma.Decimal('0') }],
    });
    await createBankTransfer({
      ...base,
      sourceBankAccountId: SOURCE,
      destinationType: 'CASH',
      destinationBankAccountId: null,
      destinationCashRegisterId: CASH,
    });
    expect(db.bankMovement.create).toHaveBeenCalledTimes(1);
    expect(db.bankMovement.create.mock.calls[0][0].data.internalTransfer).toBe(true);
  });
});

describe('unlinkBankMovementFromDocument', () => {
  it('movimiento tomado por un recibo: no se desvincula', async () => {
    db.bankMovement.findFirst.mockResolvedValue({
      id: 'm1',
      receiptId: 'r1',
      paymentOrderId: null,
      paymentOrderPayment: null,
      receiptPayment: { receipt: { fullNumber: 'R-00012' } },
    });
    await expect(unlinkBankMovementFromDocument('m1')).rejects.toThrow(
      'Este movimiento lo usa el recibo R-00012: anulá el recibo para liberarlo'
    );
    expect(db.bankMovement.update).not.toHaveBeenCalled();
  });

  it('movimiento tomado por una orden de pago: no se desvincula', async () => {
    db.bankMovement.findFirst.mockResolvedValue({
      id: 'm1',
      receiptId: null,
      paymentOrderId: 'op1',
      paymentOrderPayment: { paymentOrder: { fullNumber: 'OP-00007' } },
      receiptPayment: null,
    });
    await expect(unlinkBankMovementFromDocument('m1')).rejects.toThrow(
      'Este movimiento lo usa la orden de pago OP-00007'
    );
    expect(db.bankMovement.update).not.toHaveBeenCalled();
  });

  it('movimiento vinculado a mano: se desvincula', async () => {
    db.bankMovement.findFirst.mockResolvedValue({
      id: 'm1',
      receiptId: 'r1',
      paymentOrderId: null,
      paymentOrderPayment: null,
      receiptPayment: null,
    });
    await expect(unlinkBankMovementFromDocument('m1')).resolves.toEqual({ success: true });
    expect(db.bankMovement.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ receiptId: null, paymentOrderId: null }) })
    );
  });
});

describe('getAccountsForBankMovement', () => {
  it('solo ofrece cuentas imputables (hojas) y activas', async () => {
    db.account.findMany.mockResolvedValue([]);
    await getAccountsForBankMovement();
    expect(db.account.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'co', isActive: true, isLeaf: true } })
    );
  });
});
