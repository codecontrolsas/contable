import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { formatFiscalDate, toFiscalDate } from '@/shared/utils/fiscal-date';

// Autorización real (arca-authorization.server) con el servicio de ARCA falso
const arca = vi.hoisted(() => ({
  createArcaClient: vi.fn(),
  getLastAuthorized: vi.fn(),
  getVoucherInfo: vi.fn(),
  authorizeVoucher: vi.fn(),
  logArcaRequest: vi.fn(),
}));
vi.mock('@/shared/lib/arca', () => ({
  ...arca,
  ArcaNotConfiguredError: class ArcaNotConfiguredError extends Error {},
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForSalesInvoice: vi.fn(async () => null),
}));

const note = (id: string, originalCae: string | null) => ({
  id,
  companyId: 'company-1',
  voucherType: 'NOTA_DEBITO_A',
  fullNumber: '0003-BORRADOR',
  issueDate: new Date(),
  dueDate: null,
  netTaxed: 100,
  netNonTaxed: 0,
  netExempt: 0,
  vatAmount: 21,
  total: 121,
  pointOfSale: { number: 3 },
  customer: { taxId: '30-71234567-8', taxCondition: 'RESPONSABLE_INSCRIPTO' },
  lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, product: { type: 'SERVICE' } }],
  perceptions: [],
  originalInvoice: {
    voucherType: 'FACTURA_A',
    number: 10,
    fullNumber: '0003-00000010',
    issueDate: new Date(),
    cae: originalCae,
    pointOfSale: { number: 3, afipEnabled: true },
  },
});

const notes: Record<string, ReturnType<typeof note>> = {
  'nd-1': note('nd-1', '70000000000001'),
  'nd-2': note('nd-2', null), // la factura original no tiene CAE: inválida
};

const tx = {
  product: { upsert: vi.fn(async () => ({ id: 'prod-dif' })) },
  $executeRaw: vi.fn(async () => 1),
  arcaRequest: { findFirst: vi.fn(async () => null) },
  arcaCredential: { findFirst: vi.fn(async () => ({ cuit: '20-12345678-6' })) },
  salesInvoice: {
    findFirst: vi.fn(async () => null),
    create: vi.fn(),
    update: vi.fn(async () => ({})),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => ({ ...notes[where.id], fullNumber: '0003-00000011' })),
  },
};

const { authorizeExchangeDifferenceDocuments, createExchangeDifferenceDocument } = await import('./exchange-difference-document');
type Tx = Parameters<typeof authorizeExchangeDifferenceDocuments>[0];

const pending = (documentId: string, originalInvoiceId = 'inv-orig') => ({
  companyId: 'company-1',
  receiptId: 'rec-1',
  originalInvoiceId,
  documentId,
  pointOfSaleId: 'pos-3',
  pointOfSaleNumber: 3,
  voucherType: 'NOTA_DEBITO_A' as const,
});

beforeEach(() => {
  vi.clearAllMocks();
  arca.createArcaClient.mockResolvedValue({});
  arca.getLastAuthorized.mockResolvedValue(10);
  arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });
});

describe('authorizeExchangeDifferenceDocuments', () => {
  it('dos notas, la segunda inválida → no se autoriza ninguna', async () => {
    await expect(
      authorizeExchangeDifferenceDocuments(tx as unknown as Tx, [pending('nd-1'), pending('nd-2')]),
    ).rejects.toThrow('La factura original 0003-00000010 no tiene CAE');
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();
    expect(arca.getLastAuthorized).not.toHaveBeenCalled();
  });

  it('todas válidas → autoriza cada una', async () => {
    const result = await authorizeExchangeDifferenceDocuments(tx as unknown as Tx, [pending('nd-1')]);

    expect(arca.authorizeVoucher).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ documentId: 'nd-1', fullNumber: '0003-00000011', cae: '75123456789012' }]);
  });
});

describe('recibo con dos notas: la 1 se autoriza y la 2 falla', () => {
  // arca_requests en memoria: logArcaRequest usa el prisma global y sobrevive al rollback del recibo
  type Log = { invoiceId?: string; method: string; request: Record<string, unknown>; response: Record<string, unknown>; result: string; cae?: string };
  const logs: Log[] = [];
  type Where = { invoiceId?: string; method: string; AND?: Array<{ request: { path: string[]; equals: unknown } }> };
  const valueAt = (obj: Record<string, unknown>, path: string[]) =>
    path.reduce<unknown>((acc, key) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : undefined), obj);
  const findLog = async ({ where }: { where: Where }) => {
    const matching = logs.filter(
      (log) =>
        log.method === where.method &&
        (where.invoiceId === undefined || log.invoiceId === where.invoiceId) &&
        (where.AND ?? []).every((c) => valueAt(log.request, c.request.path) === c.request.equals),
    );
    const last = matching.at(-1);
    return last ? { result: last.result, cae: last.cae ?? null, request: last.request, response: last.response } : null;
  };

  // Cada reintento del recibo vuelve a crear las notas, con otro id
  const docs = (suffix: string) => {
    notes[`nd-a${suffix}`] = note(`nd-a${suffix}`, '70000000000001');
    notes[`nd-b${suffix}`] = note(`nd-b${suffix}`, '70000000000002');
    return [pending(`nd-a${suffix}`, 'inv-a'), pending(`nd-b${suffix}`, 'inv-b')];
  };

  beforeEach(() => {
    logs.length = 0;
    arca.logArcaRequest.mockImplementation(async (entry: Log) => {
      logs.push(entry);
    });
    tx.arcaRequest.findFirst.mockImplementation(findLog as never);
  });

  it('el recibo se revierte y el reintento recupera el CAE de la nota 1 sin volver a autorizarla', async () => {
    // Intento 1: la nota 1 (número 11) se aprueba; la nota 2 (número 12) se queda sin respuesta
    let last = 10;
    arca.getLastAuthorized.mockImplementation(async () => last);
    arca.authorizeVoucher
      .mockImplementationOnce(async () => {
        last = 11;
        return { approved: true, cae: '75000000000011', caeExpiry: new Date('2027-01-01T00:00:00Z'), observations: [], errors: [] };
      })
      .mockImplementationOnce(async () => {
        throw new Error('socket hang up');
      });

    await expect(authorizeExchangeDifferenceDocuments(tx as unknown as Tx, docs('-1'))).rejects.toThrow(
      'Error de comunicación con ARCA: socket hang up',
    );
    expect(arca.authorizeVoucher).toHaveBeenCalledTimes(2);
    expect(logs.map((l) => [l.request.CbteDesde, l.result, l.request._context])).toEqual([
      [11, 'A', { receiptId: 'rec-1', originalInvoiceId: 'inv-a', voucherType: 'NOTA_DEBITO_A' }],
      [12, 'R', { receiptId: 'rec-1', originalInvoiceId: 'inv-b', voucherType: 'NOTA_DEBITO_A' }],
    ]);

    // Reintento del mismo recibo: ARCA tiene la 11 (nota 1) y no la 12
    arca.authorizeVoucher.mockReset();
    arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75000000000012', caeExpiry: new Date(), observations: [], errors: [] });
    arca.getVoucherInfo.mockImplementation(async (_afip: unknown, number: number) =>
      number === 11
        ? { cae: '75000000000011', caeExpiry: new Date('2027-01-01T00:00:00Z'), cbteTipo: 2, docTipo: 80, docNro: 30712345678, impTotal: 121, cbteFch: '' }
        : null,
    );
    tx.salesInvoice.update.mockClear();

    await authorizeExchangeDifferenceDocuments(tx as unknown as Tx, docs('-2'));

    // La nota 1 se recupera (11, mismo CAE) sin FECAESolicitar; solo la nota 2 se autoriza (12)
    expect(arca.authorizeVoucher).toHaveBeenCalledTimes(1);
    expect(arca.authorizeVoucher.mock.calls[0][1]).toMatchObject({ CbteDesde: 12 });
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: 'nd-a-2' },
      data: expect.objectContaining({ number: 11, cae: '75000000000011' }),
    });
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: 'nd-b-2' },
      data: expect.objectContaining({ number: 12, cae: '75000000000012' }),
    });
  });
});

describe('reintento del recibo otro día (nota aprobada antes)', () => {
  type Log = { invoiceId?: string; method: string; request: Record<string, unknown>; response: Record<string, unknown>; result: string; cae?: string };
  const logs: Log[] = [];
  const valueAt = (obj: Record<string, unknown>, path: string[]) =>
    path.reduce<unknown>((acc, key) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : undefined), obj);
  const findLog = async ({ where }: { where: { invoiceId?: string; method: string; AND?: Array<{ request: { path: string[]; equals: unknown } }> } }) => {
    const last = logs
      .filter(
        (log) =>
          log.method === where.method &&
          (where.invoiceId === undefined || log.invoiceId === where.invoiceId) &&
          (where.AND ?? []).every((c) => valueAt(log.request, c.request.path) === c.request.equals),
      )
      .at(-1);
    return last ? { result: last.result, cae: last.cae ?? null, request: last.request, response: last.response } : null;
  };

  // La nota que crea el recibo, guardada en el mapa `notes` que lee la autorización real
  let seq = 0;
  type CreateArgs = { data: { voucherType: string; fullNumber: string; issueDate: Date; netTaxed: unknown; vatAmount: unknown; total: unknown } };
  const createNote = async ({ data }: CreateArgs) => {
    const id = `nd-r${++seq}`;
    notes[id] = {
      ...note(id, '70000000000001'),
      issueDate: data.issueDate,
      netTaxed: Number(data.netTaxed),
      vatAmount: Number(data.vatAmount),
      total: Number(data.total),
      lines: [{ vatRate: 21, subtotal: Number(data.netTaxed), vatAmount: Number(data.vatAmount), product: { type: 'SERVICE' } }],
    };
    return { id, fullNumber: data.fullNumber, total: Number(data.total), voucherType: data.voucherType };
  };

  const confirmReceipt = async () => {
    const document = await createExchangeDifferenceDocument(tx as unknown as Tx, {
      companyId: 'company-1',
      userId: 'user-1',
      receiptId: 'rec-9',
      invoice: {
        id: 'inv-a',
        voucherType: 'FACTURA_A',
        pointOfSaleId: 'pos-3',
        pointOfSaleNumber: 3,
        authorizeInArca: true,
        customerId: 'cust-1',
        fullNumber: '0003-00000010',
        currency: 'USD',
        exchangeRate: 1000,
        lines: [{ subtotal: 100, vatRate: 21 }],
      },
      item: { foreignAmount: 121, paymentRate: 1100, difference: 12100 },
    });
    if (!document) throw new Error('sin nota');
    return authorizeExchangeDifferenceDocuments(tx as unknown as Tx, [
      { ...pending(document.id, 'inv-a'), receiptId: 'rec-9' },
    ]);
  };

  beforeEach(() => {
    logs.length = 0;
    arca.logArcaRequest.mockImplementation(async (entry: Log) => {
      logs.push(entry);
    });
    tx.arcaRequest.findFirst.mockImplementation(findLog as never);
    tx.salesInvoice.create.mockImplementation(createNote as never);
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['ayer', 1],
    ['hace 15 días (fuera de la ventana de ARCA)', 15],
  ])('aprobada %s: la nota recreada usa esa fecha y recupera el CAE sin pedir otro', async (_label, daysAgo) => {
    const now = new Date('2026-12-22T15:00:00.000Z');
    const sentDay = new Date(now.getTime() - daysAgo * 86_400_000);

    // Intento 1 (ese día): ARCA aprueba la nota (11), pero algo posterior revierte el recibo
    vi.setSystemTime(sentDay);
    arca.authorizeVoucher.mockResolvedValueOnce({ approved: true, cae: '75000000000011', caeExpiry: new Date('2027-01-01T15:00:00Z'), observations: [], errors: [] });
    await confirmReceipt();
    expect(arca.authorizeVoucher).toHaveBeenCalledTimes(1);
    expect(logs[0].request.CbteFch).toBe(formatFiscalDate(sentDay, 'YYYYMMDD'));

    // Reintento hoy: ARCA tiene la 11 con ese CAE
    vi.setSystemTime(now);
    arca.getLastAuthorized.mockResolvedValue(11);
    arca.getVoucherInfo.mockResolvedValue({ cae: '75000000000011', caeExpiry: new Date('2027-01-01T15:00:00Z'), cbteTipo: 2, docTipo: 80, docNro: 30712345678, impTotal: 0, cbteFch: '' });
    tx.salesInvoice.update.mockClear();

    const [result] = await confirmReceipt();

    expect(arca.authorizeVoucher).toHaveBeenCalledTimes(1); // no se volvió a pedir
    expect(result.cae).toBe('75000000000011');
    const created = tx.salesInvoice.create.mock.calls.at(-1)?.[0] as CreateArgs;
    expect(created.data.issueDate.toISOString()).toBe(toFiscalDate(sentDay).toISOString());
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: result.documentId },
      data: expect.objectContaining({ number: 11, cae: '75000000000011' }),
    });
  });
});
