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
  createJournalEntryForPaymentOrder: vi.fn(),
  createJournalEntryForReceipt: vi.fn(),
  reverseJournalEntryForDocument: vi.fn(),
}));

const state = vi.hoisted(() => ({ tx: null as unknown }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    receipt: { findFirst: vi.fn(async () => ({ number: 1 })) },
    salesInvoice: {
      findMany: vi.fn(async () => [
        {
          id: '66666666-6666-4666-8666-666666666666',
          fullNumber: 'A-0001-00000001',
          total: 1000,
          currency: 'ARS',
          exchangeRate: null,
          foreignTotal: null,
          receiptItems: [],
          creditNoteApplicationsReceived: [],
          creditDebitNotes: [],
        },
      ]),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(state.tx)),
  },
}));

const { createReceipt } = await import('./actions.server');

const BANK_ID = '22222222-2222-4222-8222-222222222222';
const MOVEMENT_ID = '55555555-5555-4555-8555-555555555555';
const INVOICE_ID = '66666666-6666-4666-8666-666666666666';
const PARTY_ID = '77777777-7777-4777-8777-777777777777';

const p2002 = () =>
  new Prisma.PrismaClientKnownRequestError('dup', {
    code: 'P2002',
    clientVersion: 'x',
    meta: { target: ['bank_movement_id'] },
  });

function movementRow(overrides: Record<string, unknown> = {}) {
  return {
    id: MOVEMENT_ID,
    bankAccountId: BANK_ID,
    type: 'DEPOSIT',
    amount: new Prisma.Decimal('1000'),
    date: new Date('2026-03-10T00:00:00Z'),
    description: 'Mov',
    paymentOrderId: null,
    receiptId: null,
    bankAccount: { currency: 'ARS' },
    check: null,
    journalEntry: null,
    paymentOrderPayment: null,
    receiptPayment: null,
    ...overrides,
  };
}

const data = {
  customerId: PARTY_ID,
  date: new Date('2026-03-10T00:00:00Z'),
  items: [{ invoiceId: INVOICE_ID, amount: '1000' }],
  payments: [
    { paymentMethod: 'TRANSFER' as const, amount: '1000', bankAccountId: BANK_ID, bankMovementId: MOVEMENT_ID },
  ],
  withholdings: [],
};

function buildTx(movement: unknown, order: string[]) {
  return {
    receipt: { create: vi.fn(async () => ({ id: 'r1', fullNumber: 'R-00002' })) },
    receiptItem: { createMany: vi.fn(async () => ({})) },
    receiptWithholding: { createMany: vi.fn() },
    receiptPayment: {
      createMany: vi.fn(async () => {
        order.push('createMany');
        return {};
      }),
    },
    bankMovement: {
      findFirst: vi.fn(async () => {
        order.push('reserve');
        return movement;
      }),
    },
  };
}

describe('createReceipt con movimiento', () => {
  let order: string[];
  beforeEach(() => {
    order = [];
  });

  it('reserva el movimiento antes de crear los pagos y guarda bankMovementId', async () => {
    const tx = buildTx(movementRow(), order);
    state.tx = tx;

    await createReceipt(data);

    expect(order).toEqual(['reserve', 'createMany']);
    const rows = (tx.receiptPayment.createMany.mock.calls as unknown as [{ data: { bankMovementId: string }[] }][])[0][0].data;
    expect(rows[0].bankMovementId).toBe(MOVEMENT_ID);
  });

  it('movimiento reservado por otro borrador: no crea los pagos', async () => {
    const reserved = movementRow({
      receiptPayment: { id: 'otro', receipt: { status: 'DRAFT', fullNumber: 'R-00009' } },
    });
    const tx = buildTx(reserved, order);
    state.tx = tx;

    await expect(createReceipt(data)).rejects.toThrow('El movimiento está reservado por R-00009 (borrador)');
    expect(tx.receiptPayment.createMany).not.toHaveBeenCalled();
  });

  it('dos borradores con el mismo movimiento: el segundo recibe "El movimiento ya está tomado por otro documento"', async () => {
    const tx = buildTx(movementRow(), order);
    tx.receiptPayment.createMany.mockRejectedValue(p2002());
    state.tx = tx;

    await expect(createReceipt(data)).rejects.toThrow('El movimiento ya está tomado por otro documento');
  });
});
