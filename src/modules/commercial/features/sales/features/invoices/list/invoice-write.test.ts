import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const findFirstInvoice = vi.fn();
const findPointOfSale = vi.fn();
const findCustomer = vi.fn();
const findCompany = vi.fn();
const createInvoiceRow = vi.fn();
const updateInvoiceRow = vi.fn();
const deleteLines = vi.fn();
const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const tx = {
  salesInvoice: { create: createInvoiceRow, update: updateInvoiceRow },
  salesInvoiceLine: { deleteMany: deleteLines },
};
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesInvoice: { findFirst: findFirstInvoice },
    salesPointOfSale: { findFirst: findPointOfSale },
    contractor: { findFirst: findCustomer },
    company: { findUnique: findCompany },
    arcaRequest: { findFirst: vi.fn(async () => null) },
    $transaction: (cb: (t: typeof tx) => unknown) => cb(tx),
  },
}));

const { createInvoice, updateInvoice } = await import('./actions.server');
const { validateVoucherType } = await import('../shared/afip-validation');

// Los Decimal y las fechas se comparan como texto
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const POS = '22222222-2222-4222-8222-222222222222';
const PRODUCT = '33333333-3333-4333-8333-333333333333';

const input = (overrides: Record<string, unknown> = {}) => ({
  customerId: CUSTOMER,
  pointOfSaleId: POS,
  voucherType: 'FACTURA_A',
  // Lo que envía DateInput desde un navegador en Argentina: el día elegido a las 12:00 (15:00 UTC)
  issueDate: new Date('2026-12-01T15:00:00.000Z'),
  notes: 'nota',
  internalNotes: 'interna',
  currency: 'ARS',
  lines: [
    { productId: PRODUCT, description: 'Item 1', quantity: '2', unitPrice: '100', vatRate: '21' },
    { productId: PRODUCT, description: 'Item 2', quantity: '1', unitPrice: '50', vatRate: '10.5' },
  ],
  ...overrides,
});

const expectedLines = [
  {
    productId: PRODUCT, description: 'Item 1', quantity: '2', unitPrice: '100', vatRate: '21', vatAmount: '42',
    subtotal: '200', total: '242', discountPercent: null, discountAmount: null, quoteLineId: null,
  },
  {
    productId: PRODUCT, description: 'Item 2', quantity: '1', unitPrice: '50', vatRate: '10.5', vatAmount: '5.25',
    subtotal: '50', total: '55.25', discountPercent: null, discountAmount: null, quoteLineId: null,
  },
];

const expectedAmounts = {
  issueDate: '2026-12-01T15:00:00.000Z',
  subtotal: '250',
  netTaxed: '250',
  netNonTaxed: '0',
  netExempt: '0',
  vatAmount: '47.25',
  total: '297.25',
  globalDiscountPercent: null,
  globalDiscountAmount: null,
  currency: 'ARS',
  exchangeRate: null,
  foreignTotal: null,
  totalBeforeDiscount: '250',
  discountTotal: '0',
  notes: 'nota',
  internalNotes: 'interna',
};

beforeEach(() => {
  vi.clearAllMocks();
  findPointOfSale.mockResolvedValue({ id: POS, number: 1 });
  findCustomer.mockResolvedValue({ id: CUSTOMER, name: 'Cliente', taxCondition: 'RESPONSABLE_INSCRIPTO' });
  findCompany.mockResolvedValue({ taxStatus: 'RESPONSABLE_INSCRIPTO' });
  createInvoiceRow.mockResolvedValue({ id: 'inv-1', fullNumber: '0001-00000004', total: { toString: () => '297.25' } });
  updateInvoiceRow.mockResolvedValue({ id: 'inv-1' });
});

describe('createInvoice', () => {
  it('Factura A de 2 líneas: guarda los importes calculados', async () => {
    findFirstInvoice.mockResolvedValueOnce({ number: 3 });

    const result = await createInvoice(input());

    expect(result).toEqual({ ok: true, data: { id: 'inv-1' } });
    const { data } = createInvoiceRow.mock.calls[0][0];
    expect(plain(data)).toEqual({
      ...expectedAmounts,
      companyId: 'company-1',
      customerId: CUSTOMER,
      pointOfSaleId: POS,
      voucherType: 'FACTURA_A',
      number: 4,
      fullNumber: '0001-00000004',
      dueDate: undefined,
      otherTaxes: '0',
      originalInvoiceId: null,
      status: 'DRAFT',
      createdBy: 'user-1',
      lines: { create: expectedLines },
    });
  });

  it('tipo de comprobante que el validador rechaza → devuelve el mensaje del validador', async () => {
    findCompany.mockResolvedValue({ taxStatus: 'MONOTRIBUTO' });
    const expected = validateVoucherType('MONOTRIBUTISTA', 'RESPONSABLE_INSCRIPTO', 'FACTURA_A');
    expect(expected.isValid).toBe(false);

    const result = await createInvoice(input());

    expect(result).toEqual({ ok: false, error: expected.error });
    expect(createInvoiceRow).not.toHaveBeenCalled();
  });

  it('error inesperado de Prisma → fallback, sin filtrar el detalle interno', async () => {
    createInvoiceRow.mockRejectedValue(new Error('detalle-interno'));

    const result = await createInvoice(input());

    expect(result).toEqual({ ok: false, error: 'Error al crear la factura' });
    expect(JSON.stringify(result)).not.toContain('detalle-interno');
    expect(logger.error).toHaveBeenCalledWith('Error al crear factura', expect.anything());
  });
});

describe('updateInvoice', () => {
  it('Factura A de 2 líneas en borrador: guarda los importes calculados', async () => {
    findFirstInvoice.mockResolvedValueOnce({ id: 'inv-1', fullNumber: '0001-00000004', status: 'DRAFT', voucherType: 'FACTURA_A', cae: null });

    const result = await updateInvoice('inv-1', input());

    expect(result).toEqual({ ok: true, data: { id: 'inv-1' } });
    expect(deleteLines).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
    const { where, data } = updateInvoiceRow.mock.calls[0][0];
    expect(where).toEqual({ id: 'inv-1' });
    expect(plain(data)).toEqual({
      ...expectedAmounts,
      customerId: CUSTOMER,
      voucherType: 'FACTURA_A',
      lines: { create: expectedLines },
    });
  });

  it('con CAE la rechaza: se corrige con updateIssuedInvoice', async () => {
    findFirstInvoice.mockResolvedValueOnce({ id: 'inv-1', fullNumber: '0001-00000004', status: 'DRAFT', voucherType: 'FACTURA_A', cae: '12345678901234', total: 297.25 });

    await expect(updateInvoice('inv-1', input())).resolves.toEqual({
      ok: false,
      error: 'La factura cambió: recargá la página y volvé a editarla',
    });
    expect(updateInvoiceRow).not.toHaveBeenCalled();
  });
});
