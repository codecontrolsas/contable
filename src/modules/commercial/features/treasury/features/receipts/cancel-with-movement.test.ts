import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('server-only', () => ({}));
vi.mock('@/modules/commercial/shared/exchange-difference-document', () => ({
  createExchangeDifferenceDocument: vi.fn(),
}));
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
  createJournalEntryForReceipt: vi.fn(),
  reverseJournalEntryForDocument: vi.fn(async () => ({ action: 'reversed' })),
}));
vi.mock('@/modules/commercial/shared/sales-invoice-status', () => ({
  recalculateSalesInvoiceStatus: vi.fn(),
  resolveInvoiceStatusByPaidAmount: vi.fn(),
}));

const state = vi.hoisted(() => ({
  receipt: null as unknown,
  tx: null as unknown,
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    receipt: { findFirst: vi.fn(async () => state.receipt) },
    check: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(state.tx)),
  },
}));

const { cancelReceipt } = await import('./actions.server');

function buildTx() {
  return {
    receipt: { update: vi.fn(async () => ({})) },
    bankMovement: { create: vi.fn<(args: { data: { type: string } }) => Promise<object>>(async () => ({})), update: vi.fn(async () => ({})) },
    bankAccount: { update: vi.fn(async () => ({})) },
    receiptPayment: { updateMany: vi.fn(async () => ({ count: 1 })) },
    check: { updateMany: vi.fn() },
  };
}

function receipt(payments: unknown[], bankMovements: unknown[]) {
  return {
    id: 'r1',
    fullNumber: 'R-00001',
    journalEntryId: null,
    items: [],
    generatedDocuments: [],
    payments,
    bankMovements,
  };
}

const pay = (overrides: Record<string, unknown> = {}) => ({
  id: 'pay1',
  paymentMethod: 'TRANSFER',
  amount: new Prisma.Decimal('1000'),
  cashRegisterId: null,
  cashRegister: null,
  bankAccountId: 'cta',
  bankMovementId: null,
  ...overrides,
});

const mov = (overrides: Record<string, unknown> = {}) => ({
  id: 'mov1',
  bankAccountId: 'cta',
  amount: new Prisma.Decimal('1000'),
  type: 'DEPOSIT',
  ...overrides,
});

describe('cancelReceipt con movimientos', () => {
  let tx: ReturnType<typeof buildTx>;
  beforeEach(() => {
    tx = buildTx();
    state.tx = tx;
  });

  it('anular recibo con movimiento tomado lo libera sin contramovimiento', async () => {
    state.receipt = receipt([pay({ bankMovementId: 'mov1' })], [mov()]);

    await cancelReceipt('r1');

    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(tx.bankAccount.update).not.toHaveBeenCalled();
    expect(tx.bankMovement.update).toHaveBeenCalledWith({
      where: { id: 'mov1' },
      data: expect.objectContaining({ receiptId: null, pendingDocument: 'RECEIPT' }),
    });
    expect(tx.receiptPayment.updateMany).toHaveBeenCalledWith({
      where: { receiptId: 'r1' },
      data: { bankMovementId: null },
    });
  });

  it('anular recibo vinculado a mano lo libera', async () => {
    // Movimiento TRANSFER_IN vinculado a mano: no figura en los pagos pero es del recibo
    state.receipt = receipt([pay()], [mov({ id: 'manual', type: 'TRANSFER_IN' })]);

    await cancelReceipt('r1');

    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(tx.bankMovement.update).toHaveBeenCalledWith({
      where: { id: 'manual' },
      data: expect.objectContaining({ receiptId: null, pendingDocument: 'RECEIPT' }),
    });
  });

  it('anular recibo que creó su depósito sigue contramoviendo', async () => {
    state.receipt = receipt([pay()], [mov()]);

    await cancelReceipt('r1');

    expect(tx.bankMovement.create).toHaveBeenCalledTimes(1);
    expect(tx.bankMovement.create.mock.calls[0][0].data.type).toBe('WITHDRAWAL');
    expect(tx.bankAccount.update).toHaveBeenCalledTimes(1);
    expect(tx.bankMovement.update).not.toHaveBeenCalled();
  });
});
