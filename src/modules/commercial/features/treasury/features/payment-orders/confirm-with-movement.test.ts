import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: async () => 'user' }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: async () => 'co' }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: async () => undefined }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/components/common/DataTable/helpers', () => ({
  buildFiltersWhere: vi.fn(),
  buildDateRangeFiltersWhere: vi.fn(),
  parseSearchParams: vi.fn(),
  stateToPrismaParams: vi.fn(),
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForPaymentOrder: vi.fn(async () => null),
}));

const state = vi.hoisted(() => ({
  order: null as unknown,
  tx: null as unknown,
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    paymentOrder: { findFirst: vi.fn(async () => state.order) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(state.tx)),
  },
}));

const claim = vi.fn();
vi.mock('../../shared/bank-movement-usage/usage.server', () => ({
  claimMovementForDocument: (...args: unknown[]) => claim(...args),
  loadMovementUsage: vi.fn(),
}));

const { confirmPaymentOrder } = await import('./actions.server');

function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pay1',
    paymentMethod: 'TRANSFER',
    amount: new Prisma.Decimal('1000'),
    cashRegisterId: null,
    bankAccountId: 'cta',
    bankMovementId: null,
    card: null,
    checkNumber: null,
    ...overrides,
  };
}

function buildTx() {
  return {
    paymentOrder: { update: vi.fn(async () => ({})) },
    bankAccount: {
      findUnique: vi.fn(async () => ({ balance: new Prisma.Decimal('5000') })),
      update: vi.fn(async () => ({})),
    },
    bankMovement: { create: vi.fn(async () => ({})) },
    paymentOrderInstallment: { updateMany: vi.fn() },
  };
}

function order(payments: unknown[]) {
  return {
    id: 'op1',
    fullNumber: 'OP-00001',
    date: new Date('2026-03-10T00:00:00Z'),
    partnerId: null,
    supplierId: null,
    supplier: null,
    items: [],
    withholdings: [],
    payments,
  };
}

describe('confirmPaymentOrder con movimiento existente', () => {
  let tx: ReturnType<typeof buildTx>;
  beforeEach(() => {
    claim.mockReset();
    tx = buildTx();
    state.tx = tx;
  });

  it('pago con movimiento vinculado no crea movimiento ni cambia saldo', async () => {
    state.order = order([payment({ bankMovementId: 'mov1' })]);

    await confirmPaymentOrder('op1');

    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(tx.bankAccount.update).not.toHaveBeenCalled();
    expect(claim).toHaveBeenCalledTimes(1);
    const args = claim.mock.calls[0][1];
    expect(args.movementId).toBe('mov1');
    expect(args.paymentId).toBe('pay1');
    expect(args.document).toEqual({ kind: 'PAYMENT_ORDER', id: 'op1', fullNumber: 'OP-00001' });
    expect(args.expected.bankAccountId).toBe('cta');
    expect((args.expected.amount as Prisma.Decimal).equals(new Prisma.Decimal('1000'))).toBe(true);
  });

  it('elección de B2 toma el movimiento elegido', async () => {
    state.order = order([payment()]);

    await confirmPaymentOrder('op1', { pay1: 'movElegido' });

    expect(claim.mock.calls[0][1].movementId).toBe('movElegido');
    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(tx.bankAccount.update).not.toHaveBeenCalled();
  });

  it('pago sin movimiento sigue creando uno', async () => {
    state.order = order([payment()]);

    await confirmPaymentOrder('op1');

    expect(claim).not.toHaveBeenCalled();
    expect(tx.bankMovement.create).toHaveBeenCalledTimes(1);
    expect(tx.bankAccount.update).toHaveBeenCalledTimes(1);
  });

  it('elección con paymentId ajeno falla', async () => {
    state.order = order([payment()]);

    await expect(confirmPaymentOrder('op1', { ajeno: 'mov' })).rejects.toThrow();
    expect(claim).not.toHaveBeenCalled();
    expect(tx.paymentOrder.update).not.toHaveBeenCalled();
  });

  it('dos borradores con el mismo movimiento: el segundo recibe "El movimiento ya está tomado por otro documento"', async () => {
    state.order = order([payment({ bankMovementId: 'mov1' })]);
    claim.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'x',
        meta: { target: ['bank_movement_id'] },
      })
    );

    await expect(confirmPaymentOrder('op1')).rejects.toThrow(
      'El movimiento ya está tomado por otro documento'
    );
  });
});
