import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { formatFiscalDate, toFiscalDate } from '@/shared/utils/fiscal-date';

const calls = vi.hoisted(() => [] as string[]);
const mocks = vi.hoisted(() => ({
  createJournalEntryForSalesInvoice: vi.fn(),
  reserveArcaNumber: vi.fn(),
  authorizeReservedInvoice: vi.fn(),
  approvedAttemptIssueDate: vi.fn(),
}));

vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForSalesInvoice: mocks.createJournalEntryForSalesInvoice,
}));
vi.mock('@/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server', () => ({
  reserveArcaNumber: mocks.reserveArcaNumber,
  authorizeReservedInvoice: mocks.authorizeReservedInvoice,
  approvedAttemptIssueDate: mocks.approvedAttemptIssueDate,
}));

const tx = {
  salesInvoice: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
  product: { upsert: vi.fn() },
};

const { createExchangeDifferenceDocument, authorizeExchangeDifferenceDocument, receiptTransactionTimeout } = await import(
  './exchange-difference-document'
);
type Tx = Parameters<typeof createExchangeDifferenceDocument>[0];
const fakeTx = tx as unknown as Tx;

const input = (authorizeInArca: boolean) => ({
  companyId: 'company-1',
  userId: 'user-1',
  receiptId: 'rcpt-1',
  invoice: {
    id: 'inv-1',
    voucherType: 'FACTURA_A' as const,
    pointOfSaleId: 'pos-1',
    pointOfSaleNumber: 3,
    authorizeInArca,
    customerId: 'cust-1',
    fullNumber: '0003-00000010',
    currency: 'USD',
    exchangeRate: 1000,
    lines: [{ subtotal: 100, vatRate: 21 }],
  },
  item: { foreignAmount: 121, paymentRate: 1100, difference: 12100 },
});

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  tx.product.upsert.mockResolvedValue({ id: 'prod-dif' });
  mocks.approvedAttemptIssueDate.mockResolvedValue(null);
  tx.salesInvoice.findFirst.mockResolvedValue({ number: 4 });
  tx.salesInvoice.create.mockImplementation(async ({ data }: { data: { fullNumber: string; voucherType: string } }) => ({
    id: 'nd-1',
    fullNumber: data.fullNumber,
    total: 12100,
    voucherType: data.voucherType,
  }));
  tx.salesInvoice.findUniqueOrThrow.mockResolvedValue({ fullNumber: '0003-00000009' });
  mocks.createJournalEntryForSalesInvoice.mockImplementation(async () => {
    calls.push('journal');
    return 'je-1';
  });
  mocks.reserveArcaNumber.mockImplementation(async () => {
    calls.push('reserve');
    return { afip: {}, number: 9 };
  });
  mocks.authorizeReservedInvoice.mockImplementation(async () => {
    calls.push('authorize');
    return { cae: '75123456789012', caeExpiry: new Date() };
  });
});

describe('createExchangeDifferenceDocument', () => {
  it('punto de venta manual: numera con el último + 1 y genera el asiento', async () => {
    const document = await createExchangeDifferenceDocument(fakeTx, input(false));

    expect(document).toMatchObject({ id: 'nd-1', fullNumber: '0003-00000005', pendingArcaAuthorization: false });
    expect(tx.salesInvoice.create.mock.calls[0][0].data).toMatchObject({ number: 5, voucherType: 'NOTA_DEBITO_A' });
    expect(mocks.createJournalEntryForSalesInvoice).toHaveBeenCalledWith('nd-1', 'company-1', tx);
    expect(mocks.reserveArcaNumber).not.toHaveBeenCalled();
  });

  it('la fecha de emisión es el día argentino de hoy al mediodía (no se corre de día en el servidor)', async () => {
    await createExchangeDifferenceDocument(fakeTx, input(false));

    const { issueDate } = tx.salesInvoice.create.mock.calls[0][0].data as { issueDate: Date };
    expect(issueDate.toISOString()).toBe(toFiscalDate().toISOString());
    expect(formatFiscalDate(issueDate, 'HH:mm')).toBe('12:00');
  });

  it('punto de venta electrónico: queda sin número y sin asiento hasta autorizarla', async () => {
    const document = await createExchangeDifferenceDocument(fakeTx, input(true));

    expect(document).toMatchObject({ id: 'nd-1', fullNumber: '0003-BORRADOR', pendingArcaAuthorization: true });
    expect(tx.salesInvoice.create.mock.calls[0][0].data).toMatchObject({ number: null, fullNumber: '0003-BORRADOR' });
    expect(tx.salesInvoice.findFirst).not.toHaveBeenCalled();
    expect(mocks.createJournalEntryForSalesInvoice).not.toHaveBeenCalled();
    expect(mocks.reserveArcaNumber).not.toHaveBeenCalled();
  });
});

describe('createExchangeDifferenceDocument: reintento del recibo otro día', () => {
  it('si ARCA ya aprobó esta nota, la recrea con la fecha que se envió (no la de hoy)', async () => {
    const sentDay = new Date('2026-12-21T15:00:00.000Z');
    mocks.approvedAttemptIssueDate.mockResolvedValue(sentDay);

    await createExchangeDifferenceDocument(fakeTx, input(true));

    expect(mocks.approvedAttemptIssueDate).toHaveBeenCalledWith(tx, {
      companyId: 'company-1',
      context: { receiptId: 'rcpt-1', originalInvoiceId: 'inv-1', voucherType: 'NOTA_DEBITO_A' },
    });
    const { issueDate } = tx.salesInvoice.create.mock.calls[0][0].data as { issueDate: Date };
    expect(issueDate).toEqual(sentDay);
  });

  it('sin intento aprobado (o punto de venta manual) usa la fecha de hoy', async () => {
    await createExchangeDifferenceDocument(fakeTx, input(true));
    expect((tx.salesInvoice.create.mock.calls[0][0].data as { issueDate: Date }).issueDate).toEqual(toFiscalDate());

    await createExchangeDifferenceDocument(fakeTx, input(false));
    expect(mocks.approvedAttemptIssueDate).toHaveBeenCalledTimes(1);
  });
});

describe('authorizeExchangeDifferenceDocument', () => {
  it('reserva el número de ARCA, genera el asiento con ese número y pide el CAE al final', async () => {
    const result = await authorizeExchangeDifferenceDocument(fakeTx, {
      companyId: 'company-1',
      receiptId: 'rcpt-1',
      originalInvoiceId: 'inv-1',
      documentId: 'nd-1',
      pointOfSaleId: 'pos-1',
      pointOfSaleNumber: 3,
      voucherType: 'NOTA_DEBITO_A',
    });

    expect(calls).toEqual(['reserve', 'journal', 'authorize']);
    // Clave estable de la nota entre reintentos del recibo (su id cambia si el recibo se revierte)
    const attemptContext = { receiptId: 'rcpt-1', originalInvoiceId: 'inv-1', voucherType: 'NOTA_DEBITO_A' };
    expect(mocks.reserveArcaNumber).toHaveBeenCalledWith(
      tx,
      { id: 'nd-1', companyId: 'company-1', pointOfSaleId: 'pos-1', pointOfSaleNumber: 3, voucherType: 'NOTA_DEBITO_A' },
      { attemptContext },
    );
    expect(mocks.authorizeReservedInvoice).toHaveBeenCalledWith(tx, 'nd-1', { afip: {}, number: 9 }, { linkLogToInvoice: false, attemptContext });
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({ where: { id: 'nd-1' }, data: { journalEntryId: 'je-1' } });
    expect(result).toEqual({ fullNumber: '0003-00000009', cae: '75123456789012' });
  });

  it('si ARCA rechaza, el error se propaga (el recibo entero se revierte)', async () => {
    mocks.authorizeReservedInvoice.mockRejectedValue(new Error('ARCA rechazó el comprobante: [10048] Error'));

    await expect(
      authorizeExchangeDifferenceDocument(fakeTx, {
        companyId: 'company-1',
        receiptId: 'rcpt-1',
        originalInvoiceId: 'inv-1',
        documentId: 'nd-1',
        pointOfSaleId: 'pos-1',
        pointOfSaleNumber: 3,
        voucherType: 'NOTA_DEBITO_A',
      }),
    ).rejects.toThrow('ARCA rechazó el comprobante');
  });
});

describe('receiptTransactionTimeout', () => {
  it('60 s más 30 s por nota electrónica, con tope de 5 minutos', () => {
    expect(receiptTransactionTimeout(0)).toBe(60_000);
    expect(receiptTransactionTimeout(1)).toBe(90_000);
    expect(receiptTransactionTimeout(3)).toBe(150_000);
    expect(receiptTransactionTimeout(50)).toBe(300_000);
  });
});
