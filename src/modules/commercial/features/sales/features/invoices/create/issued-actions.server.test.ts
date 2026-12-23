import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('server-only', () => ({}));

const checkPermission = vi.fn();
const findPos = vi.fn();
const findCustomer = vi.fn();
const findInvoice = vi.fn();
const createRow = vi.fn();
const updateRow = vi.fn();
const createLines = vi.fn();
const deleteLines = vi.fn();
const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };

vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const tx = {
  salesInvoice: { create: createRow, updateMany: updateRow },
  salesInvoiceLine: { deleteMany: deleteLines, createMany: createLines },
};
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesPointOfSale: { findFirst: findPos },
    contractor: { findFirst: findCustomer },
    salesInvoice: { findFirst: findInvoice },
    $transaction: (cb: (t: typeof tx) => unknown) => cb(tx),
  },
}));

const { createIssuedInvoice, updateIssuedInvoice } = await import('./issued-actions.server');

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
  updateRow.mockResolvedValue({ count: 1 });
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

describe('updateIssuedInvoice', () => {
  const OTHER_POS = '55555555-5555-4555-8555-555555555555';
  /** Primera búsqueda: la propia factura (borrador con CAE); las demás, sin resultados. */
  const draft = (overrides: Record<string, unknown> = {}) =>
    findInvoice.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      where.id === 'inv-1' ? { id: 'inv-1', cae: '70123456789012', total: 121, ...overrides } : null
    );

  beforeEach(() => {
    draft();
  });

  it('sin permiso no toca prisma', async () => {
    checkPermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(updateIssuedInvoice('inv-1', input())).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.invoices', 'update', { redirect: true });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it('corrige el número, el punto de venta, el tipo y el CAE', async () => {
    findPos.mockResolvedValue({ id: OTHER_POS, number: 4, afipEnabled: true });
    const result = await updateIssuedInvoice(
      'inv-1',
      input({ pointOfSaleId: OTHER_POS, voucherType: 'FACTURA_B', number: 12977, cae: '70999999999999' })
    );
    expect(result).toEqual({ ok: true, data: { id: 'inv-1' } });
    expect(deleteLines).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
    const { where, data } = updateRow.mock.calls[0][0];
    expect(where).toEqual({ id: 'inv-1', companyId: 'company-1', status: 'DRAFT' });
    expect(plain(data)).toMatchObject({
      pointOfSaleId: OTHER_POS,
      voucherType: 'FACTURA_B',
      number: 12977,
      fullNumber: '0004-00012977',
      cae: '70999999999999',
      caeExpiryDate: '2026-12-11T00:00:00.000Z',
    });
    expect(data.lines).toBeUndefined();
    const lineRows = createLines.mock.calls[0][0].data;
    expect(lineRows).toHaveLength(1);
    expect(lineRows[0]).toMatchObject({ invoiceId: 'inv-1', quoteLineId: null, productId: PRODUCT });
    expect(findInvoice.mock.calls[0][0].where).toEqual({ id: 'inv-1', companyId: 'company-1', status: 'DRAFT' });
  });

  it('si cambia el CAE, se borra el ambiente de ARCA (el nuevo no lo dio el sistema)', async () => {
    await updateIssuedInvoice('inv-1', input({ cae: '70999999999999' }));
    expect(updateRow.mock.calls[0][0].data.arcaEnvironment).toBeNull();
  });

  it('con el mismo CAE el ambiente de ARCA no se toca', async () => {
    await updateIssuedInvoice('inv-1', input());
    expect(updateRow.mock.calls[0][0].data).not.toHaveProperty('arcaEnvironment');
  });

  it('el duplicado excluye a la propia factura', async () => {
    await updateIssuedInvoice('inv-1', input());
    const duplicateWhere = findInvoice.mock.calls[1][0].where;
    expect(duplicateWhere).toMatchObject({ pointOfSaleId: POS, voucherType: 'FACTURA_A', number: 12977 });
    expect(duplicateWhere.id).toEqual({ not: 'inv-1' });
  });

  it('con otra factura con ese número avisa y no guarda', async () => {
    findInvoice.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      where.id === 'inv-1' ? { id: 'inv-1', cae: '70123456789012', total: 121 } : { id: 'otra' }
    );
    expect(await updateIssuedInvoice('inv-1', input())).toEqual({
      ok: false,
      error: 'Ya existe la Factura A 0003-00012977',
    });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it('un P2002 al guardar da el mismo aviso', async () => {
    updateRow.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' })
    );
    expect(await updateIssuedInvoice('inv-1', input())).toEqual({
      ok: false,
      error: 'Ya existe la Factura A 0003-00012977',
    });
  });

  it('una factura no borrador o de otra empresa no se encuentra', async () => {
    findInvoice.mockResolvedValue(null);
    expect(await updateIssuedInvoice('inv-1', input())).toEqual({
      ok: false,
      error: 'Factura no encontrada o no está en borrador',
    });
    expect(findInvoice.mock.calls[0][0].where).toEqual({ id: 'inv-1', companyId: 'company-1', status: 'DRAFT' });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it('una factura sin CAE se edita por la edición común', async () => {
    draft({ cae: null });
    expect(await updateIssuedInvoice('inv-1', input())).toEqual({
      ok: false,
      error: 'La factura cambió: recargá la página y volvé a editarla',
    });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it('con punto de venta AFIP y sin CAE avisa y no guarda', async () => {
    findPos.mockResolvedValue({ id: POS, number: 3, afipEnabled: true });
    expect(await updateIssuedInvoice('inv-1', input({ cae: null, caeExpiryDate: null }))).toEqual({
      ok: false,
      error: 'El punto de venta 0003 emite con AFIP: cargá el CAE y su vencimiento',
    });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it('un punto de venta de otra empresa no se acepta', async () => {
    findPos.mockResolvedValue(null);
    expect(await updateIssuedInvoice('inv-1', input())).toEqual({
      ok: false,
      error: 'El punto de venta no existe o está inactivo',
    });
    expect(findPos.mock.calls[0][0].where).toMatchObject({ companyId: 'company-1', isActive: true });
  });

  it('rechaza un recibo', async () => {
    expect(await updateIssuedInvoice('inv-1', input({ voucherType: 'RECIBO' }))).toEqual({
      ok: false,
      error: 'Los recibos no se cargan como factura',
    });
  });

  it('conserva el vínculo con la factura original', async () => {
    const ORIGINAL = '44444444-4444-4444-8444-444444444444';
    findInvoice.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      where.id === 'inv-1' || where.id === ORIGINAL ? { id: where.id, cae: '70123456789012', total: 121 } : null
    );
    const result = await updateIssuedInvoice(
      'inv-1',
      input({ voucherType: 'NOTA_CREDITO_A', originalInvoiceId: ORIGINAL })
    );
    expect(result).toEqual({ ok: true, data: { id: 'inv-1' } });
    expect(updateRow.mock.calls[0][0].data.originalInvoiceId).toBe(ORIGINAL);
  });

  it('una emitida no puede quedar sin CAE aunque el punto de venta no emita con AFIP', async () => {
    expect(await updateIssuedInvoice('inv-1', input({ cae: null, caeExpiryDate: null }))).toEqual({
      ok: false,
      error: 'Una factura emitida tiene que tener CAE y su vencimiento',
    });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it('si la confirmaron mientras tanto no toca las líneas', async () => {
    updateRow.mockResolvedValue({ count: 0 });
    expect(await updateIssuedInvoice('inv-1', input())).toEqual({
      ok: false,
      error: 'Factura no encontrada o no está en borrador',
    });
    expect(deleteLines).not.toHaveBeenCalled();
    expect(createLines).not.toHaveBeenCalled();
  });

  it('mantiene el total guardado como impreso (absorbe hasta $1)', async () => {
    draft({ total: 120.5 });
    await updateIssuedInvoice('inv-1', input());
    expect(plain(updateRow.mock.calls[0][0].data).total).toBe('120.5');
  });
});
