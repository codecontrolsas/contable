import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  findFirstReceipt: vi.fn(),
  transaction: vi.fn(),
  hasActiveArcaCredential: vi.fn(),
  createExchangeDifferenceDocument: vi.fn(),
  authorizeExchangeDifferenceDocuments: vi.fn(),
}));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { receipt: { findFirst: mocks.findFirstReceipt }, $transaction: mocks.transaction },
}));
vi.mock('@/shared/lib/arca', () => ({
  ArcaNotConfiguredError: class ArcaNotConfiguredError extends Error {},
}));
vi.mock('@/shared/lib/arca/active-credential.server', () => ({
  hasActiveArcaCredential: mocks.hasActiveArcaCredential,
}));
vi.mock('@/modules/commercial/shared/exchange-difference-document', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/commercial/shared/exchange-difference-document')>()),
  createExchangeDifferenceDocument: mocks.createExchangeDifferenceDocument,
  authorizeExchangeDifferenceDocuments: mocks.authorizeExchangeDifferenceDocuments,
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  assertRoundingAccountReady: vi.fn(async () => undefined),
  createJournalEntryForReceipt: vi.fn(async () => null),
  reverseJournalEntryForDocument: vi.fn(),
}));

import { ArcaCommunicationError, ArcaRejectedError } from '@/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server';
import { confirmReceipt } from './actions.server';

describe('confirmReceipt: errores de ARCA', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirstReceipt.mockResolvedValue({ id: 'r-1', fullNumber: '0001-00000001', items: [], payments: [] });
  });

  it('devuelve el rechazo de ARCA con sus observaciones en vez de tirarlo', async () => {
    mocks.transaction.mockRejectedValue(new ArcaRejectedError(['Obs 1'], ['Error 10016']));

    const result = await confirmReceipt('r-1');

    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining('ARCA rechazó el comprobante'),
      arcaFailure: { arca: { observations: ['Obs 1'], errors: ['Error 10016'] } },
    });
  });

  it('devuelve los errores de comunicación sin detalle de ARCA', async () => {
    mocks.transaction.mockRejectedValue(new ArcaCommunicationError(new Error('timeout')));

    const result = await confirmReceipt('r-1');

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('ARCA') });
    expect(result).toHaveProperty('arcaFailure');
    expect(result).not.toHaveProperty('arcaFailure.arca');
  });

  it('los errores que no son de ARCA vuelven como rechazo común, sin detalle de ARCA', async () => {
    mocks.transaction.mockRejectedValue(new Error('falla de base'));

    const result = await confirmReceipt('r-1');

    expect(result).toEqual({ ok: false, error: 'Error al confirmar recibo' });
  });

  it('devuelve success cuando confirma', async () => {
    mocks.transaction.mockResolvedValue(undefined);

    expect(await confirmReceipt('r-1')).toEqual({ ok: true, data: null });
  });
});

describe('confirmReceipt: diferencia de cambio en una factura de punto de venta electrónico', () => {
  const tx = {
    receipt: { update: vi.fn() },
    receiptItem: { create: vi.fn(), aggregate: vi.fn(async () => ({ _sum: { amount: 0 } })) },
    salesCreditNoteApplication: { create: vi.fn(), aggregate: vi.fn(async () => ({ _sum: { amount: 0 } })) },
    salesInvoice: { update: vi.fn() },
  };

  // Recibo con un cobro en USD de una factura de PV electrónico: el dólar subió → ND
  const receipt = {
    id: 'r-1',
    fullNumber: '0001-00000001',
    date: new Date(),
    customerId: 'cust-1',
    payments: [],
    withholdings: [],
    items: [
      {
        invoiceId: 'inv-1',
        amount: 121000,
        exchangeRate: 1100,
        foreignAmount: 121,
        exchangeDifference: 12100,
        invoice: {
          id: 'inv-1',
          voucherType: 'FACTURA_A',
          pointOfSaleId: 'pos-3',
          pointOfSale: { number: 3, afipEnabled: true },
          customerId: 'cust-1',
          fullNumber: '0003-00000010',
          currency: 'USD',
          exchangeRate: 1000,
          total: 121000,
          lines: [{ subtotal: 100000, vatRate: 21 }],
        },
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirstReceipt.mockResolvedValue(receipt);
    mocks.transaction.mockImplementation((cb: (t: typeof tx) => unknown) => cb(tx));
    mocks.authorizeExchangeDifferenceDocuments.mockResolvedValue([]);
    mocks.createExchangeDifferenceDocument.mockImplementation(
      async (_tx: unknown, p: { invoice: { authorizeInArca: boolean } }) => ({
        id: 'nd-1',
        fullNumber: p.invoice.authorizeInArca ? '0003-BORRADOR' : '0003-00000005',
        total: 12100,
        voucherType: 'NOTA_DEBITO_A',
        pendingArcaAuthorization: p.invoice.authorizeInArca,
      }),
    );
  });

  it('con credencial ARCA activa: la nota se autoriza en ARCA con su clave estable y el timeout crece', async () => {
    mocks.hasActiveArcaCredential.mockResolvedValue(true);

    expect(await confirmReceipt('r-1')).toEqual({ ok: true, data: null });

    expect(mocks.createExchangeDifferenceDocument.mock.calls[0][1].invoice.authorizeInArca).toBe(true);
    expect(mocks.authorizeExchangeDifferenceDocuments).toHaveBeenCalledWith(tx, [
      {
        companyId: 'company-1',
        receiptId: 'r-1',
        originalInvoiceId: 'inv-1',
        documentId: 'nd-1',
        pointOfSaleId: 'pos-3',
        pointOfSaleNumber: 3,
        voucherType: 'NOTA_DEBITO_A',
      },
    ]);
    expect(mocks.transaction.mock.calls[0][1]).toEqual({ timeout: 90_000, maxWait: 10_000 });
  });

  it('sin credencial ARCA activa: como antes, la nota se numera localmente sin CAE y el recibo se confirma', async () => {
    mocks.hasActiveArcaCredential.mockResolvedValue(false);

    expect(await confirmReceipt('r-1')).toEqual({ ok: true, data: null });

    expect(mocks.hasActiveArcaCredential).toHaveBeenCalledWith('company-1');
    expect(mocks.createExchangeDifferenceDocument.mock.calls[0][1].invoice.authorizeInArca).toBe(false);
    expect(mocks.authorizeExchangeDifferenceDocuments).toHaveBeenCalledWith(tx, []);
    expect(mocks.transaction.mock.calls[0][1]).toEqual({ timeout: 60_000, maxWait: 10_000 });
  });
});
