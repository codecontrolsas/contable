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

const state = vi.hoisted(() => ({ tx: null as unknown, existing: null as unknown }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    paymentOrder: {
      findFirst: vi.fn(async (args: { select: { number?: boolean } }) =>
        args.select.number ? { number: 1 } : state.existing
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(state.tx)),
  },
}));

const { createPaymentOrder, updatePaymentOrder } = await import('./actions.server');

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
    type: 'WITHDRAWAL',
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
  supplierId: PARTY_ID,
  date: new Date('2026-03-10T00:00:00Z'),
  items: [{ invoiceId: INVOICE_ID, amount: '1000' }],
  payments: [
    { paymentMethod: 'TRANSFER' as const, amount: '1000', bankAccountId: BANK_ID, bankMovementId: MOVEMENT_ID },
  ],
  withholdings: [],
};

function buildTx(movement: unknown, order: string[]) {
  return {
    paymentOrder: { create: vi.fn(async () => ({ id: 'op1', fullNumber: 'OP-00002' })), update: vi.fn(async () => ({})) },
    paymentOrderItem: { createMany: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({})) },
    paymentOrderWithholding: { createMany: vi.fn(), deleteMany: vi.fn(async () => ({})) },
    paymentOrderPayment: {
      createMany: vi.fn(async () => {
        order.push('createMany');
        return {};
      }),
      deleteMany: vi.fn(async () => ({})),
    },
    bankMovement: {
      findFirst: vi.fn(async () => {
        order.push('reserve');
        return movement;
      }),
    },
  };
}

describe('createPaymentOrder con movimiento', () => {
  let order: string[];
  beforeEach(() => {
    order = [];
  });

  it('reserva el movimiento antes de crear los pagos y guarda bankMovementId', async () => {
    const tx = buildTx(movementRow(), order);
    state.tx = tx;

    await createPaymentOrder(data);

    expect(order).toEqual(['reserve', 'createMany']);
    const rows = (tx.paymentOrderPayment.createMany.mock.calls as unknown as [{ data: { bankMovementId: string }[] }][])[0][0].data;
    expect(rows[0].bankMovementId).toBe(MOVEMENT_ID);
  });

  it('movimiento reservado por otro borrador: no crea los pagos', async () => {
    const reserved = movementRow({
      paymentOrderPayment: { id: 'otro', paymentOrder: { status: 'DRAFT', fullNumber: 'OP-00007' } },
    });
    const tx = buildTx(reserved, order);
    state.tx = tx;

    await expect(createPaymentOrder(data)).rejects.toThrow('El movimiento está reservado por OP-00007 (borrador)');
    expect(tx.paymentOrderPayment.createMany).not.toHaveBeenCalled();
  });

  it('dos borradores con el mismo movimiento: el segundo recibe "El movimiento ya está tomado por otro documento"', async () => {
    const tx = buildTx(movementRow(), order);
    tx.paymentOrderPayment.createMany.mockRejectedValue(p2002());
    state.tx = tx;

    await expect(createPaymentOrder(data)).rejects.toThrow('El movimiento ya está tomado por otro documento');
  });

  it('un P2002 de otra clave (numeración) conserva el error original', async () => {
    const tx = buildTx(movementRow(), order);
    tx.paymentOrder.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup numero', {
        code: 'P2002',
        clientVersion: 'x',
        meta: { target: ['companyId', 'number'] },
      })
    );
    state.tx = tx;

    const promise = createPaymentOrder(data);
    await expect(promise).rejects.toThrow('dup numero');
    await expect(promise).rejects.not.toThrow('El movimiento ya está tomado');
  });
});

describe('updatePaymentOrder con movimiento', () => {
  let order: string[];
  beforeEach(() => {
    order = [];
    state.existing = { id: 'op1', status: 'DRAFT', fullNumber: 'OP-00002', payments: [{ id: 'old' }] };
  });

  it('el propio borrador puede volver a guardar su movimiento; reserva antes de recrear pagos', async () => {
    const own = movementRow({
      paymentOrderPayment: { id: 'old', paymentOrder: { status: 'DRAFT', fullNumber: 'OP-00002' } },
    });
    const tx = buildTx(own, order);
    state.tx = tx;

    await updatePaymentOrder('op1', data);

    expect(order).toEqual(['reserve', 'createMany']);
    const rows = (tx.paymentOrderPayment.createMany.mock.calls as unknown as [{ data: { bankMovementId: string }[] }][])[0][0].data;
    expect(rows[0].bankMovementId).toBe(MOVEMENT_ID);
  });

  it('colisión @unique al guardar: "El movimiento ya está tomado por otro documento"', async () => {
    const tx = buildTx(movementRow(), order);
    tx.paymentOrderPayment.createMany.mockRejectedValue(p2002());
    state.tx = tx;

    await expect(updatePaymentOrder('op1', data)).rejects.toThrow(
      'El movimiento ya está tomado por otro documento'
    );
  });
});
