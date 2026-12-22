import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('server-only', () => ({}));

const checkPermission = vi.fn();
const findPos = vi.fn();
const findCustomer = vi.fn();
const findInvoice = vi.fn();
const createRow = vi.fn();
const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };

vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const tx = { salesInvoice: { create: createRow } };
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesPointOfSale: { findFirst: findPos },
    contractor: { findFirst: findCustomer },
    salesInvoice: { findFirst: findInvoice },
    $transaction: (cb: (t: typeof tx) => unknown) => cb(tx),
  },
}));

const { createIssuedInvoice } = await import('./issued-actions.server');

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const POS = '22222222-2222-4222-8222-222222222222';
const PRODUCT = '33333333-3333-4333-8333-333333333333';

const input = (overrides: Record<string, unknown> = {}) => ({
  customerId: CUSTOMER,
  pointOfSaleId: POS,
  voucherType: 'FACTURA_A',
  number: 12977,
  issueDate: '2026-12-01T00:00:00.000Z',
  cae: '70123456789012',
  caeExpiryDate: '2026-12-11T00:00:00.000Z',
  printedTotal: null,
  currency: 'ARS',
  lines: [{ productId: PRODUCT, description: 'Servicio', quantity: '1', unitPrice: '100', vatRate: '21' }],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  findPos.mockResolvedValue({ id: POS, number: 3, afipEnabled: false });
  findCustomer.mockResolvedValue({ id: CUSTOMER });
  findInvoice.mockResolvedValue(null);
  createRow.mockResolvedValue({ id: 'inv-1' });
});

describe('createIssuedInvoice', () => {
  it('sin permiso no toca prisma', async () => {
    checkPermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(createIssuedInvoice(input())).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.invoices', 'create', { redirect: true });
    expect(findPos).not.toHaveBeenCalled();
    expect(createRow).not.toHaveBeenCalled();
  });

  it('guarda el número, el CAE y su vencimiento del archivo', async () => {
    const result = await createIssuedInvoice(input());
    expect(result).toEqual({ ok: true, data: { id: 'inv-1' } });
    const { data } = createRow.mock.calls[0][0];
    expect(plain(data)).toMatchObject({
      companyId: 'company-1',
      number: 12977,
      fullNumber: '0003-00012977',
      cae: '70123456789012',
      caeExpiryDate: '2026-12-11T00:00:00.000Z',
      status: 'DRAFT',
      createdBy: 'user-1',
      total: '121',
    });
    expect(data.lines.create[0].quoteLineId).toBeNull();
  });

  it('un cliente RI con Factura B se guarda igual', async () => {
    findCustomer.mockResolvedValue({ id: CUSTOMER, taxCondition: 'RESPONSABLE_INSCRIPTO' });
    expect(await createIssuedInvoice(input({ voucherType: 'FACTURA_B' }))).toEqual({
      ok: true,
      data: { id: 'inv-1' },
    });
  });

  it('con punto de venta AFIP y sin CAE avisa y no guarda', async () => {
    findPos.mockResolvedValue({ id: POS, number: 3, afipEnabled: true });
    expect(await createIssuedInvoice(input({ cae: null, caeExpiryDate: null }))).toEqual({
      ok: false,
      error: 'El punto de venta 0003 emite con AFIP: cargá el CAE y su vencimiento',
    });
    expect(createRow).not.toHaveBeenCalled();
  });

  it('rechaza un CAE de 13 dígitos', async () => {
    expect(await createIssuedInvoice(input({ cae: '7012345678901' }))).toMatchObject({ ok: false });
    expect(createRow).not.toHaveBeenCalled();
  });

  it('rechaza un recibo', async () => {
    expect(await createIssuedInvoice(input({ voucherType: 'RECIBO' }))).toEqual({
      ok: false,
      error: 'Los recibos no se cargan como factura',
    });
  });

  it('con un duplicado existente avisa y no crea', async () => {
    findInvoice.mockResolvedValue({ id: 'otra' });
    expect(await createIssuedInvoice(input())).toEqual({
      ok: false,
      error: 'Ya existe la Factura A 0003-00012977',
    });
    expect(createRow).not.toHaveBeenCalled();
  });

  it('un P2002 en el create da el mismo aviso', async () => {
    createRow.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' })
    );
    expect(await createIssuedInvoice(input())).toEqual({
      ok: false,
      error: 'Ya existe la Factura A 0003-00012977',
    });
  });

  it('una factura original de otra empresa o de otro cliente no se acepta', async () => {
    const ORIGINAL = '44444444-4444-4444-8444-444444444444';
    expect(await createIssuedInvoice(input({ voucherType: 'NOTA_CREDITO_A', originalInvoiceId: ORIGINAL }))).toEqual({
      ok: false,
      error: 'La factura original no existe o es de otro cliente',
    });
    expect(findInvoice.mock.calls[0][0]).toMatchObject({
      where: { id: ORIGINAL, companyId: 'company-1', customerId: CUSTOMER },
    });
    expect(createRow).not.toHaveBeenCalled();
  });

  it('una factura original del mismo cliente se guarda como vínculo', async () => {
    const ORIGINAL = '44444444-4444-4444-8444-444444444444';
    findInvoice.mockResolvedValueOnce({ id: ORIGINAL }).mockResolvedValueOnce(null);
    expect(await createIssuedInvoice(input({ voucherType: 'NOTA_CREDITO_A', originalInvoiceId: ORIGINAL }))).toEqual({
      ok: true,
      data: { id: 'inv-1' },
    });
    expect(createRow.mock.calls[0][0].data.originalInvoiceId).toBe(ORIGINAL);
  });

  it('sin factura original no la busca', async () => {
    await createIssuedInvoice(input());
    expect(findInvoice).toHaveBeenCalledTimes(1); // solo el duplicado
  });

  it('un punto de venta de otra empresa no se acepta', async () => {
    findPos.mockResolvedValue(null);
    expect(await createIssuedInvoice(input())).toEqual({
      ok: false,
      error: 'El punto de venta no existe o está inactivo',
    });
    expect(findPos.mock.calls[0][0].where).toMatchObject({ companyId: 'company-1', isActive: true });
  });
});
