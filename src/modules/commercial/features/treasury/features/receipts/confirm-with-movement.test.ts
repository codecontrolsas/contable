import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { UserFacingError } from '@/shared/utils/action-result';

vi.mock('server-only', () => ({}));
vi.mock('@/modules/commercial/shared/exchange-difference-document', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/commercial/shared/exchange-difference-document')>()),
  createExchangeDifferenceDocument: vi.fn(),
  authorizeExchangeDifferenceDocuments: vi.fn(async () => []),
}));
vi.mock('@/shared/lib/arca/active-credential.server', () => ({ hasActiveArcaCredential: vi.fn(async () => false) }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: async () => 'user' }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: async () => 'co' }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: async () => undefined }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('@/shared/components/common/DataTable/helpers', () => ({
  buildFiltersWhere: vi.fn(),
  buildDateRangeFiltersWhere: vi.fn(),
  parseSearchParams: vi.fn(),
  stateToPrismaParams: vi.fn(),
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  assertRoundingAccountReady: vi.fn(async () => undefined),
  createJournalEntryForReceipt: vi.fn(async () => null),
  reverseJournalEntryForDocument: vi.fn(),
}));

const state = vi.hoisted(() => ({
  receipt: null as unknown,
  tx: null as unknown,
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    receipt: { findFirst: vi.fn(async () => state.receipt) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(state.tx)),
  },
}));

const claim = vi.fn();
vi.mock('../../shared/bank-movement-usage/usage.server', () => ({
  claimMovementForDocument: (...args: unknown[]) => claim(...args),
  loadMovementUsage: vi.fn(),
}));

const { confirmReceipt } = await import('./actions.server');

function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pay1',
    paymentMethod: 'TRANSFER',
    amount: new Prisma.Decimal('1000'),
    cashRegisterId: null,
    bankAccountId: 'cta',
    bankMovementId: null,
    checkNumber: null,
    ...overrides,
  };
}

function buildTx() {
  return {
    receipt: { update: vi.fn(async () => ({})) },
    bankAccount: {
      findUnique: vi.fn(async () => ({ balance: new Prisma.Decimal('5000') })),
      update: vi.fn(async () => ({})),
    },
    bankMovement: { create: vi.fn(async () => ({})) },
  };
}

function receipt(payments: unknown[]) {
  return {
    id: 'r1',
    fullNumber: 'R-00001',
    date: new Date('2026-03-10T00:00:00Z'),
    customerId: 'cli',
    items: [],
    withholdings: [],
    payments,
  };
}

describe('confirmReceipt con movimiento existente', () => {
  let tx: ReturnType<typeof buildTx>;
  beforeEach(() => {
    claim.mockReset();
    tx = buildTx();
    state.tx = tx;
  });

  it('pago con movimiento vinculado no crea movimiento ni cambia saldo', async () => {
    state.receipt = receipt([payment({ bankMovementId: 'mov1' })]);

    expect(await confirmReceipt('r1')).toEqual({ ok: true, data: null });

    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(tx.bankAccount.update).not.toHaveBeenCalled();
    const args = claim.mock.calls[0][1];
    expect(args.movementId).toBe('mov1');
    expect(args.paymentId).toBe('pay1');
    expect(args.document).toEqual({ kind: 'RECEIPT', id: 'r1', fullNumber: 'R-00001' });
    expect((args.expected.amount as Prisma.Decimal).equals(new Prisma.Decimal('1000'))).toBe(true);
  });

  it('elección de B2 toma el movimiento elegido', async () => {
    state.receipt = receipt([payment()]);

    await confirmReceipt('r1', { pay1: 'movElegido' });

    expect(claim.mock.calls[0][1].movementId).toBe('movElegido');
    expect(tx.bankMovement.create).not.toHaveBeenCalled();
  });

  it('pago sin movimiento sigue creando uno', async () => {
    state.receipt = receipt([payment()]);

    await confirmReceipt('r1');

    expect(claim).not.toHaveBeenCalled();
    expect(tx.bankMovement.create).toHaveBeenCalledTimes(1);
    expect(tx.bankAccount.update).toHaveBeenCalledTimes(1);
  });

  it('elección con paymentId ajeno falla', async () => {
    state.receipt = receipt([payment()]);

    expect(await confirmReceipt('r1', { ajeno: 'mov' })).toMatchObject({ ok: false });
    expect(claim).not.toHaveBeenCalled();
    expect(tx.receipt.update).not.toHaveBeenCalled();
  });

  it('dos borradores con el mismo movimiento: el segundo recibe "El movimiento ya está tomado por otro documento"', async () => {
    state.receipt = receipt([payment({ bankMovementId: 'mov1' })]);
    claim.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'x',
        meta: { target: ['bank_movement_id'] },
      })
    );

    expect(await confirmReceipt('r1')).toEqual({
      ok: false,
      error: 'El movimiento ya está tomado por otro documento',
    });
  });

  it('el movimiento cambió: el mensaje vuelve como resultado, no como excepción', async () => {
    state.receipt = receipt([payment({ bankMovementId: 'mov1' })]);
    const message = 'El movimiento bancario cambió mientras se preparaba el documento: recargá la página';
    claim.mockRejectedValue(new UserFacingError(message));

    expect(await confirmReceipt('r1')).toEqual({ ok: false, error: message });
  });
});
