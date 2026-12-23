import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { UserFacingError } from '@/shared/utils/action-result';
import { ROUNDING_TOLERANCE_MESSAGE } from '../../shared/rounding';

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

const accounting = vi.hoisted(() => ({
  assertRoundingAccountReady: vi.fn<(args: unknown, tx: unknown) => Promise<void>>(async () => undefined),
  createJournalEntryForReceipt: vi.fn(async () => null),
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  ...accounting,
  reverseJournalEntryForDocument: vi.fn(),
}));

// Resolución del ítem: cada test fija lo que "calcula" el servidor (ARS o USD con diferencia de cambio)
const resolved = vi.hoisted(() => ({
  item: { amount: 86024.92, exchangeRate: null, foreignAmount: null, exchangeDifference: null } as {
    amount: number;
    exchangeRate: number | null;
    foreignAmount: number | null;
    exchangeDifference: number | null;
  },
}));
vi.mock('../../shared/receipt-totals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../shared/receipt-totals')>()),
  resolveReceiptItem: vi.fn(() => resolved.item),
}));

const state = vi.hoisted(() => ({ tx: null as unknown, receipt: null as unknown }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    receipt: {
      findFirst: vi.fn(async (args: { select?: unknown }) => (args.select ? { number: 1 } : state.receipt)),
    },
    salesInvoice: {
      findMany: vi.fn(async () => [
        {
          id: '66666666-6666-4666-8666-666666666666',
          fullNumber: 'A-0001-00000001',
          total: 90000,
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

const { createReceipt, confirmReceipt } = await import('./actions.server');

const INVOICE_ID = '66666666-6666-4666-8666-666666666666';
const BANK_ID = '22222222-2222-4222-8222-222222222222';
const PARTY_ID = '77777777-7777-4777-8777-777777777777';

function dataFor(itemAmount: string, paid: string) {
  const items: { invoiceId: string; amount: string; exchangeDifference?: string }[] = [{ invoiceId: INVOICE_ID, amount: itemAmount }];
  return {
    customerId: PARTY_ID,
    date: new Date('2026-03-10T00:00:00Z'),
    items,
    payments: [{ paymentMethod: 'TRANSFER' as const, amount: paid, bankAccountId: BANK_ID }],
    withholdings: [],
  };
}

function buildCreateTx() {
  return {
    receipt: { create: vi.fn(async () => ({ id: 'r1', fullNumber: 'R-00002' })) },
    receiptItem: { createMany: vi.fn(async () => ({})) },
    receiptWithholding: { createMany: vi.fn() },
    receiptPayment: { createMany: vi.fn(async () => ({})) },
    bankMovement: { findFirst: vi.fn() },
  };
}

type CreateCall = [{ data: { totalAmount: Prisma.Decimal; roundingAdjustment: Prisma.Decimal } }];
const created = (tx: ReturnType<typeof buildCreateTx>) => (tx.receipt.create.mock.calls as unknown as CreateCall[])[0][0].data;

describe('createReceipt con ajuste por redondeo', () => {
  let tx: ReturnType<typeof buildCreateTx>;
  beforeEach(() => {
    tx = buildCreateTx();
    state.tx = tx;
    resolved.item = { amount: 86024.92, exchangeRate: null, foreignAmount: null, exchangeDifference: null };
  });

  it('factura de 86.024,92 cobrada con 86025 guarda total 86024.92 y ajuste -0.08', async () => {
    await createReceipt(dataFor('86024.92', '86025'));

    const data = created(tx);
    expect(Number(data.totalAmount)).toBe(86024.92);
    expect(Number(data.roundingAdjustment)).toBe(-0.08);
  });

  it('cobro exacto guarda ajuste 0', async () => {
    await createReceipt(dataFor('86024.92', '86024.92'));

    expect(Number(created(tx).roundingAdjustment)).toBe(0);
  });

  it('diferencia de 1,01 se rechaza con el mensaje de tolerancia', async () => {
    await expect(createReceipt(dataFor('86024.92', '86025.93'))).rejects.toThrow(ROUNDING_TOLERANCE_MESSAGE);
    expect(tx.receipt.create).not.toHaveBeenCalled();
  });

  it('factura en USD: el ajuste se mide contra importe + diferencia de cambio a favor', async () => {
    resolved.item = { amount: 1000, exchangeRate: 1100, foreignAmount: 1, exchangeDifference: 50 };

    // El navegador manda la diferencia de cambio; el servidor la recalcula igual (acá, vía resolveReceiptItem)
    const input = dataFor('1000', '1050.40');
    input.items = [{ ...input.items[0], exchangeDifference: '50' }];
    await createReceipt(input);

    const data = created(tx);
    expect(Number(data.totalAmount)).toBe(1050);
    expect(Number(data.roundingAdjustment)).toBe(-0.4);
  });
});

function confirmable(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    fullNumber: 'R-00001',
    date: new Date('2026-03-10T00:00:00Z'),
    customerId: 'cli',
    items: [],
    withholdings: [],
    payments: [],
    roundingAdjustment: new Prisma.Decimal('0.92'),
    ...overrides,
  };
}

describe('confirmReceipt con ajuste por redondeo', () => {
  let tx: {
    receipt: { update: ReturnType<typeof vi.fn> };
    bankAccount: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    bankMovement: { create: ReturnType<typeof vi.fn> };
  };
  beforeEach(() => {
    accounting.assertRoundingAccountReady.mockClear();
    accounting.createJournalEntryForReceipt.mockClear();
    tx = {
      receipt: { update: vi.fn(async () => ({})) },
      bankAccount: {
        findUnique: vi.fn(async () => ({ balance: new Prisma.Decimal('5000') })),
        update: vi.fn(async () => ({})),
      },
      bankMovement: { create: vi.fn(async () => ({})) },
    };
    state.tx = tx;
  });

  it('verifica la cuenta de redondeo antes de mover fondos y generar el asiento', async () => {
    state.receipt = confirmable({
      payments: [
        { id: 'pay1', paymentMethod: 'TRANSFER', amount: new Prisma.Decimal('1000'), cashRegisterId: null, bankAccountId: 'cta', bankMovementId: null, checkNumber: null },
      ],
    });

    expect(await confirmReceipt('r1')).toEqual({ ok: true, data: null });

    expect(accounting.assertRoundingAccountReady).toHaveBeenCalledWith(
      { companyId: 'co', kind: 'RECEIPT', adjustment: 0.92 },
      tx
    );
    expect(accounting.assertRoundingAccountReady.mock.invocationCallOrder[0]).toBeLessThan(
      tx.bankMovement.create.mock.invocationCallOrder[0]
    );
    expect(accounting.assertRoundingAccountReady.mock.invocationCallOrder[0]).toBeLessThan(
      accounting.createJournalEntryForReceipt.mock.invocationCallOrder[0]
    );
  });

  it('si falta la cuenta de redondeo no confirma y devuelve el motivo', async () => {
    accounting.assertRoundingAccountReady.mockRejectedValueOnce(new UserFacingError('Falta la cuenta de redondeo'));
    state.receipt = confirmable({
      payments: [
        { id: 'pay1', paymentMethod: 'TRANSFER', amount: new Prisma.Decimal('1000'), cashRegisterId: null, bankAccountId: 'cta', bankMovementId: null, checkNumber: null },
      ],
    });

    expect(await confirmReceipt('r1')).toMatchObject({ ok: false, error: 'Falta la cuenta de redondeo' });
    expect(tx.bankMovement.create).not.toHaveBeenCalled();
    expect(accounting.createJournalEntryForReceipt).not.toHaveBeenCalled();
  });
});
