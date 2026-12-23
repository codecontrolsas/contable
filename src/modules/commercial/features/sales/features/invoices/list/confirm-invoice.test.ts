import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '@/generated/prisma/client';

vi.mock('server-only', () => ({}));

const calls = vi.hoisted(() => [] as string[]);
const mocks = vi.hoisted(() => ({
  findFirstInvoice: vi.fn(),
  findFirstArcaRequest: vi.fn(),
  transaction: vi.fn(),
  reserveArcaNumber: vi.fn(),
  authorizeReservedInvoice: vi.fn(),
  createJournalEntryForSalesInvoice: vi.fn(),
  reverseJournalEntryForDocument: vi.fn(),
}));
const logger = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/arca', () => ({
  ArcaNotConfiguredError: class ArcaNotConfiguredError extends Error {},
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForSalesInvoice: mocks.createJournalEntryForSalesInvoice,
  reverseJournalEntryForDocument: mocks.reverseJournalEntryForDocument,
}));
vi.mock('@/modules/commercial/shared/quote-invoicing.server', () => ({
  applyQuoteInvoicing: vi.fn(),
  assertQuoteLinesInvoiceable: vi.fn(),
}));
vi.mock('@/modules/commercial/shared/credit-note-compensation', () => ({ applySalesCreditNote: vi.fn() }));
vi.mock('../shared/arca-authorization.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../shared/arca-authorization.server')>()),
  reserveArcaNumber: mocks.reserveArcaNumber,
  authorizeReservedInvoice: mocks.authorizeReservedInvoice,
}));

const tx = {
  salesInvoice: { updateMany: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
  salesInvoiceLine: { deleteMany: vi.fn() },
  warehouse: { findFirst: vi.fn() },
  warehouseStock: { findUnique: vi.fn(), upsert: vi.fn() },
  stockMovement: { create: vi.fn(), findMany: vi.fn() },
  deliveryNote: { updateMany: vi.fn() },
};
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesInvoice: { findFirst: mocks.findFirstInvoice },
    arcaRequest: { findFirst: mocks.findFirstArcaRequest },
    $transaction: mocks.transaction,
  },
}));

const { confirmInvoice, cancelInvoice, updateInvoice } = await import('./actions.server');
const { ArcaRejectedError, ArcaNumberConflictError } = await import('../shared/arca-authorization.server');
const { ArcaNotConfiguredError } = await import('@/shared/lib/arca');

const draft = (overrides: Record<string, unknown> = {}) => ({
  id: 'inv-1',
  companyId: 'company-1',
  customerId: 'cust-1',
  pointOfSaleId: 'pos-1',
  voucherType: 'FACTURA_A',
  number: null,
  fullNumber: '0002-BORRADOR',
  status: 'DRAFT',
  cae: null,
  currency: 'ARS',
  issueDate: new Date(),
  updatedAt: new Date(),
  journalEntryId: null,
  pointOfSale: { number: 2, afipEnabled: true },
  lines: [
    {
      productId: 'prod-1',
      quantity: new Prisma.Decimal(1),
      product: { id: 'prod-1', code: 'P1', name: 'Producto', trackStock: true, type: 'PRODUCT' },
    },
  ],
  deliveryNotes: [],
  ...overrides,
});

const reserved = { afip: {}, number: 8 };
const caeExpiry = new Date('2027-01-01T03:00:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  mocks.transaction.mockImplementation((cb: (t: typeof tx) => unknown) => cb(tx));
  mocks.findFirstInvoice.mockResolvedValue(draft());
  mocks.findFirstArcaRequest.mockResolvedValue(null);
  tx.salesInvoice.updateMany.mockImplementation(async () => {
    calls.push('claim');
    return { count: 1 };
  });
  tx.salesInvoice.findUniqueOrThrow.mockImplementation(async () => {
    calls.push('read');
    return {
      id: 'inv-1',
      voucherType: 'FACTURA_A',
      fullNumber: calls.includes('reserve') ? '0002-00000008' : '0002-BORRADOR',
      total: new Prisma.Decimal(121),
      customerId: 'cust-1',
      originalInvoiceId: null,
    };
  });
  tx.warehouse.findFirst.mockResolvedValue({ id: 'wh-1' });
  tx.warehouseStock.findUnique.mockResolvedValue({ quantity: new Prisma.Decimal(10) });
  tx.stockMovement.create.mockImplementation(async () => {
    calls.push('stock');
  });
  tx.stockMovement.findMany.mockResolvedValue([]);
  mocks.createJournalEntryForSalesInvoice.mockImplementation(async () => {
    calls.push('journal');
    return null;
  });
  mocks.reserveArcaNumber.mockImplementation(async () => {
    calls.push('reserve');
    return reserved;
  });
  mocks.authorizeReservedInvoice.mockImplementation(async () => {
    calls.push('authorize');
    return { cae: '75123456789012', caeExpiry };
  });
});

describe('confirmInvoice en punto de venta electrónico', () => {
  it('reserva el número, usa el fullNumber reservado y autoriza como último paso', async () => {
    const result = await confirmInvoice('inv-1');

    expect(result).toEqual({ success: true, id: 'inv-1', fullNumber: '0002-00000008', cae: '75123456789012' });
    expect(calls).toEqual(['claim', 'reserve', 'read', 'stock', 'journal', 'authorize']);
    expect(mocks.reserveArcaNumber).toHaveBeenCalledWith(tx, {
      id: 'inv-1',
      companyId: 'company-1',
      pointOfSaleId: 'pos-1',
      pointOfSaleNumber: 2,
      voucherType: 'FACTURA_A',
    });
    expect(mocks.authorizeReservedInvoice).toHaveBeenCalledWith(tx, 'inv-1', reserved);
    expect(tx.stockMovement.create.mock.calls[0][0].data.notes).toBe('Factura 0002-00000008');
    expect(mocks.transaction.mock.calls[0][1]).toEqual({ timeout: 60_000, maxWait: 10_000 });
  });

  it('rechazo de ARCA → success false con el detalle, sin tirar', async () => {
    mocks.authorizeReservedInvoice.mockRejectedValue(new ArcaRejectedError(['[10016] Fecha inválida'], []));

    const result = await confirmInvoice('inv-1');

    expect(result).toEqual({
      success: false,
      error: 'ARCA rechazó el comprobante: [10016] Fecha inválida',
      arca: { observations: ['[10016] Fecha inválida'], errors: [] },
    });
  });

  it('sin credencial ARCA → success false con el mensaje', async () => {
    mocks.reserveArcaNumber.mockRejectedValue(new ArcaNotConfiguredError('La empresa no tiene una credencial ARCA activa'));

    const result = await confirmInvoice('inv-1');

    expect(result).toEqual({ success: false, error: 'La empresa no tiene una credencial ARCA activa' });
    expect(mocks.authorizeReservedInvoice).not.toHaveBeenCalled();
  });

  it('número ya existente → success false con el mensaje', async () => {
    mocks.reserveArcaNumber.mockRejectedValue(new ArcaNumberConflictError(8));

    const result = await confirmInvoice('inv-1');

    expect(result).toMatchObject({ success: false, error: expect.stringContaining('ARCA asigna el número 8') });
  });

  it('fecha de emisión fuera de la ventana de ARCA → success false antes de la transacción', async () => {
    mocks.findFirstInvoice.mockResolvedValue(draft({ issueDate: new Date('2020-01-01T00:00:00.000Z') }));

    const result = await confirmInvoice('inv-1');

    expect(result).toMatchObject({ success: false, error: expect.stringContaining('La fecha de emisión') });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('fuera de la ventana pero con un intento recuperable (CAE aprobado) → intenta recuperar', async () => {
    mocks.findFirstInvoice.mockResolvedValue(draft({ issueDate: new Date('2020-01-01T00:00:00.000Z') }));
    mocks.findFirstArcaRequest.mockResolvedValue({ result: 'A', cae: '75123456789012', response: { approved: true } });

    const result = await confirmInvoice('inv-1');

    expect(mocks.transaction).toHaveBeenCalled();
    expect(result).toMatchObject({ success: true, cae: '75123456789012' });
  });

  it('borrador ya emitido (con CAE) → se confirma sin contactar a ARCA', async () => {
    mocks.findFirstInvoice.mockResolvedValue(draft({ number: 5, fullNumber: '0002-00000005', cae: '70000000000001' }));

    const result = await confirmInvoice('inv-1');

    expect(result).toMatchObject({ success: true, id: 'inv-1' });
    expect(mocks.reserveArcaNumber).not.toHaveBeenCalled();
    expect(mocks.authorizeReservedInvoice).not.toHaveBeenCalled();
  });

  it('stock insuficiente → success false con el mensaje', async () => {
    tx.warehouseStock.findUnique.mockResolvedValue({ quantity: new Prisma.Decimal(0) });

    await expect(confirmInvoice('inv-1')).resolves.toEqual({
      success: false,
      error: expect.stringContaining('Stock insuficiente'),
    });
    expect(mocks.authorizeReservedInvoice).not.toHaveBeenCalled();
  });

  it('un error inesperado se registra y devuelve el mensaje genérico', async () => {
    mocks.reserveArcaNumber.mockRejectedValue(new Error('detalle-interno'));

    const result = await confirmInvoice('inv-1');

    expect(result).toEqual({ success: false, error: 'Error al confirmar la factura' });
    expect(logger.error).toHaveBeenCalledWith('Error al confirmar factura', expect.anything());
  });
});

describe('confirmInvoice en punto de venta manual', () => {
  it('no contacta a ARCA', async () => {
    mocks.findFirstInvoice.mockResolvedValue(
      draft({ number: 4, fullNumber: '0001-00000004', pointOfSale: { number: 1, afipEnabled: false } }),
    );

    const result = await confirmInvoice('inv-1');

    expect(result).toMatchObject({ success: true, id: 'inv-1' });
    expect(mocks.reserveArcaNumber).not.toHaveBeenCalled();
    expect(mocks.authorizeReservedInvoice).not.toHaveBeenCalled();
  });
});

const PENDING_ARCA = 'Este borrador tiene una autorización pendiente en ARCA: confirmalo para recuperarla';
const approvedAttempt = { result: 'A', cae: '75123456789012', response: { approved: true } };
const noResponseAttempt = { result: 'R', cae: null, response: { noResponse: true, error: 'socket hang up' } };

describe('updateInvoice', () => {
  // Factura A en un PV electrónico, editada a las 23:30 (hora local)
  const formData = {
    customerId: '11111111-1111-4111-8111-111111111111',
    pointOfSaleId: '22222222-2222-4222-8222-222222222222',
    voucherType: 'FACTURA_A',
    issueDate: new Date('2026-12-23T02:30:00.000Z'), // 22/12 23:30 en Argentina
    currency: 'ARS',
    lines: [
      { productId: '33333333-3333-4333-8333-333333333333', description: 'Producto', quantity: '1', unitPrice: '100', vatRate: '21' },
    ],
  };

  beforeEach(() => {
    tx.salesInvoice.update.mockResolvedValue({ id: 'inv-1' });
  });

  it.each([
    ['aprobado con CAE', approvedAttempt],
    ['sin respuesta de ARCA', noResponseAttempt],
  ])('borrador con un intento recuperable en ARCA (%s) → no se edita', async (_name, attempt) => {
    mocks.findFirstArcaRequest.mockResolvedValue(attempt);

    await expect(updateInvoice('inv-1', formData)).resolves.toEqual({ ok: false, error: PENDING_ARCA });
    expect(mocks.findFirstArcaRequest).toHaveBeenCalledWith(expect.objectContaining({ where: { invoiceId: 'inv-1', method: 'FECAESolicitar' } }));
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('un intento sin respuesta ya resuelto como no autorizado no bloquea la edición', async () => {
    mocks.findFirstArcaRequest.mockResolvedValue({ result: 'R', cae: null, response: { resolved: 'not-authorized', number: 5 } });

    await expect(updateInvoice('inv-1', formData)).resolves.toEqual({ ok: true, data: { id: 'inv-1' } });
  });

  it('un rechazo previo de ARCA no bloquea la edición; la fecha de emisión se guarda al mediodía argentino', async () => {
    mocks.findFirstArcaRequest.mockResolvedValue({ result: 'R', cae: null, response: { approved: false } });

    await expect(updateInvoice('inv-1', formData)).resolves.toEqual({ ok: true, data: { id: 'inv-1' } });
    const { issueDate } = tx.salesInvoice.update.mock.calls[0][0].data as { issueDate: Date };
    expect(issueDate.toISOString()).toBe('2026-12-22T15:00:00.000Z');
  });
});

describe('cancelInvoice', () => {
  const issued = (overrides: Record<string, unknown> = {}) => ({
    ...draft({ number: 8, fullNumber: '0002-00000008', status: 'CONFIRMED', cae: '75123456789012' }),
    generatedByReceipt: null,
    receiptItems: [],
    ...overrides,
  });

  it('con CAE → no se anula: hay que emitir una nota de crédito', async () => {
    mocks.findFirstInvoice.mockResolvedValue(issued());

    await expect(cancelInvoice('inv-1')).resolves.toEqual({
      ok: false,
      error: 'Un comprobante autorizado por ARCA no se anula: emití una nota de crédito',
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('borrador con un intento recuperable en ARCA → no se anula', async () => {
    mocks.findFirstInvoice.mockResolvedValue({ ...draft(), generatedByReceipt: null, receiptItems: [] });
    mocks.findFirstArcaRequest.mockResolvedValue(noResponseAttempt);

    await expect(cancelInvoice('inv-1')).resolves.toEqual({ ok: false, error: PENDING_ARCA });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('borrador sin intentos en ARCA → se anula', async () => {
    mocks.findFirstInvoice.mockResolvedValue({ ...draft(), generatedByReceipt: null, receiptItems: [] });

    await expect(cancelInvoice('inv-1')).resolves.toEqual({ ok: true, data: { id: 'inv-1' } });
  });

  it('borrador ya emitido (con CAE, sin confirmar) → se puede anular', async () => {
    mocks.findFirstInvoice.mockResolvedValue(issued({ status: 'DRAFT' }));

    await expect(cancelInvoice('inv-1')).resolves.toEqual({ ok: true, data: { id: 'inv-1' } });
    expect(tx.salesInvoice.updateMany).toHaveBeenCalled();
  });
});
