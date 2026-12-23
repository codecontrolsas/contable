import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { ROUNDING_TOLERANCE_MESSAGE } from '../../shared/rounding';

vi.mock('server-only', () => ({}));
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

const accounting = vi.hoisted(() => ({
  createJournalEntryForPaymentOrder: vi.fn(async () => null),
  assertRoundingAccountReady: vi.fn(async () => undefined),
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => accounting);

const state = vi.hoisted(() => ({ tx: null as unknown, order: null as unknown }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    paymentOrder: {
      findFirst: vi.fn(async (args: { select?: { number?: boolean } }) =>
        args.select?.number ? { number: 1 } : state.order
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(state.tx)),
  },
}));

const { prisma } = await import('@/shared/lib/prisma');
const { createPaymentOrder, updatePaymentOrder, confirmPaymentOrder } = await import('./actions.server');

const BANK_ID = '22222222-2222-4222-8222-222222222222';
const INVOICE_ID = '66666666-6666-4666-8666-666666666666';
const PARTY_ID = '77777777-7777-4777-8777-777777777777';

function dataFor(itemAmount: string, paymentAmount: string) {
  return {
    supplierId: PARTY_ID,
    date: new Date('2026-03-10T00:00:00Z'),
    items: [{ invoiceId: INVOICE_ID, amount: itemAmount }],
    payments: [{ paymentMethod: 'TRANSFER' as const, amount: paymentAmount, bankAccountId: BANK_ID }],
    withholdings: [],
  };
}

function buildTx() {
  return {
    paymentOrder: {
      create: vi.fn(async () => ({ id: 'op1', fullNumber: 'OP-00002' })),
      update: vi.fn(async () => ({})),
    },
    paymentOrderItem: {
      createMany: vi.fn(async () => ({})),
      deleteMany: vi.fn(async () => ({})),
      aggregate: vi.fn(async () => ({ _sum: { amount: new Prisma.Decimal('86024.92') } })),
    },
    paymentOrderWithholding: { createMany: vi.fn(), deleteMany: vi.fn(async () => ({})) },
    paymentOrderPayment: { createMany: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({})) },
    purchaseCreditNoteApplication: { aggregate: vi.fn(async () => ({ _sum: { amount: null } })) },
    purchaseInvoice: { update: vi.fn(async () => ({})) },
    bankMovement: { create: vi.fn(async () => ({})), findFirst: vi.fn(async () => null) },
    bankAccount: {
      findUnique: vi.fn(async () => ({ balance: new Prisma.Decimal('500000') })),
      update: vi.fn(async () => ({})),
    },
    paymentOrderInstallment: { updateMany: vi.fn() },
  };
}

const adjustmentOf = (tx: ReturnType<typeof buildTx>) =>
  Number(
    (tx.paymentOrder.create.mock.calls as unknown as [{ data: { roundingAdjustment: Prisma.Decimal } }][])[0][0].data
      .roundingAdjustment
  );

describe('ajuste por redondeo al crear una orden de pago', () => {
  let tx: ReturnType<typeof buildTx>;
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockClear();
    tx = buildTx();
    state.tx = tx;
  });

  it('factura de 86024.92 pagada con 86025 guarda el ajuste -0.08 y el total de la factura', async () => {
    await createPaymentOrder(dataFor('86024.92', '86025'));

    const created = (tx.paymentOrder.create.mock.calls as unknown as [{ data: { totalAmount: Prisma.Decimal } }][])[0][0];
    expect(Number(created.data.totalAmount)).toBe(86024.92);
    expect(adjustmentOf(tx)).toBe(-0.08);
  });

  it('diferencia mayor a $1 se rechaza sin abrir la transacción', async () => {
    await expect(createPaymentOrder(dataFor('100', '101.01'))).rejects.toThrow(ROUNDING_TOLERANCE_MESSAGE);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('pago exacto guarda ajuste 0', async () => {
    await createPaymentOrder(dataFor('100', '100'));
    expect(adjustmentOf(tx)).toBe(0);
  });
});

describe('ajuste por redondeo al editar una orden de pago', () => {
  it('borrador con ítem 100 y pago 100 guarda ajuste 0', async () => {
    const tx = buildTx();
    state.tx = tx;
    state.order = { id: 'op1', status: 'DRAFT', fullNumber: 'OP-00001', payments: [] };

    await updatePaymentOrder('op1', dataFor('100', '100'));

    const updated = (tx.paymentOrder.update.mock.calls as unknown as [{ data: { roundingAdjustment: Prisma.Decimal } }][])[0][0];
    expect(Number(updated.data.roundingAdjustment)).toBe(0);
  });

  it('guarda el ajuste calculado y rechaza lo que supera $1', async () => {
    const tx = buildTx();
    state.tx = tx;
    state.order = { id: 'op1', status: 'DRAFT', fullNumber: 'OP-00001', payments: [] };

    await updatePaymentOrder('op1', dataFor('86024.92', '86025'));
    const updated = (tx.paymentOrder.update.mock.calls as unknown as [{ data: { roundingAdjustment: Prisma.Decimal } }][])[0][0];
    expect(Number(updated.data.roundingAdjustment)).toBe(-0.08);

    await expect(updatePaymentOrder('op1', dataFor('100', '102'))).rejects.toThrow(ROUNDING_TOLERANCE_MESSAGE);
  });
});

function confirmable(overrides: Record<string, unknown> = {}) {
  return {
    id: 'op1',
    fullNumber: 'OP-00001',
    date: new Date('2026-03-10T00:00:00Z'),
    partnerId: null,
    supplierId: null,
    supplier: null,
    items: [],
    withholdings: [],
    payments: [],
    roundingAdjustment: new Prisma.Decimal('-0.08'),
    ...overrides,
  };
}

describe('ajuste por redondeo al confirmar una orden de pago', () => {
  let tx: ReturnType<typeof buildTx>;
  beforeEach(() => {
    accounting.assertRoundingAccountReady.mockClear();
    accounting.createJournalEntryForPaymentOrder.mockClear();
    tx = buildTx();
    state.tx = tx;
  });

  it('verifica la cuenta de redondeo antes de generar el asiento', async () => {
    state.order = confirmable();

    expect(await confirmPaymentOrder('op1')).toEqual({ ok: true, data: null });

    expect(accounting.assertRoundingAccountReady).toHaveBeenCalledWith(
      { companyId: 'co', kind: 'PAYMENT_ORDER', adjustment: -0.08 },
      tx
    );
    expect(accounting.assertRoundingAccountReady.mock.invocationCallOrder[0]).toBeLessThan(
      accounting.createJournalEntryForPaymentOrder.mock.invocationCallOrder[0]
    );
  });

  it('si falta la cuenta de redondeo no confirma y devuelve el motivo', async () => {
    accounting.assertRoundingAccountReady.mockRejectedValueOnce(
      new (await import('@/shared/utils/action-result')).UserFacingError('Falta la cuenta de redondeo')
    );
    state.order = confirmable({
      payments: [
        { id: 'pay1', paymentMethod: 'TRANSFER', amount: new Prisma.Decimal('1000'), cashRegisterId: null, bankAccountId: 'cta', bankMovementId: null, card: null, checkNumber: null },
      ],
    });

    expect(await confirmPaymentOrder('op1')).toMatchObject({ ok: false, error: 'Falta la cuenta de redondeo' });
    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(accounting.createJournalEntryForPaymentOrder).not.toHaveBeenCalled();
  });

  it('OP de devolución a socio no verifica la cuenta de redondeo', async () => {
    state.order = confirmable({ partnerId: 'socio1' });

    await confirmPaymentOrder('op1');

    expect(accounting.assertRoundingAccountReady).not.toHaveBeenCalled();
  });

  it('factura de 86.024,92 imputada por completo queda PAGADA', async () => {
    state.order = confirmable({
      items: [
        {
          invoiceId: INVOICE_ID,
          expenseId: null,
          amount: new Prisma.Decimal('86024.92'),
          invoice: { total: new Prisma.Decimal('86024.92') },
          expense: null,
        },
      ],
    });

    await confirmPaymentOrder('op1');

    expect(tx.purchaseInvoice.update).toHaveBeenCalledWith({ where: { id: INVOICE_ID }, data: { status: 'PAID' } });
  });
});
