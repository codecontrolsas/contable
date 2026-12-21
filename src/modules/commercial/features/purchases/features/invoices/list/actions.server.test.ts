import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PurchaseInvoiceFormInput } from '../shared/validators';

const SUPPLIER_ID = '11111111-1111-4111-8111-111111111111';

const findFirstInvoice = vi.fn();
const findUniqueInvoice = vi.fn();
const create = vi.fn();
const update = vi.fn();
const findFirstSupplier = vi.fn();
const deleteLines = vi.fn();
const deletePerceptions = vi.fn();
const logError = vi.fn();

const tx = {
  purchaseInvoice: { update },
  purchaseInvoiceLine: { deleteMany: deleteLines },
  purchaseInvoicePerception: { deleteMany: deletePerceptions },
};

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: logError, info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForPurchaseInvoice: vi.fn(),
  reverseJournalEntryForDocument: vi.fn(),
}));
vi.mock('@/modules/commercial/shared/credit-note-compensation', () => ({
  applyPurchaseCreditNote: vi.fn(),
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    purchaseInvoice: { findFirst: findFirstInvoice, findUnique: findUniqueInvoice, create },
    supplier: { findFirst: findFirstSupplier },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  },
}));

const { createPurchaseInvoice, updatePurchaseInvoice } = await import('./actions.server');

function input(overrides: Partial<PurchaseInvoiceFormInput> = {}): PurchaseInvoiceFormInput {
  return {
    supplierId: SUPPLIER_ID,
    voucherType: 'FACTURA_A',
    pointOfSale: '0001',
    number: '00000123',
    issueDate: new Date('2026-12-01T12:00:00Z'),
    lines: [
      { description: 'Servicio', quantity: '1', unitCost: '1000', vatRate: '21', lineType: 'TAXED' },
    ],
    perceptions: [],
    ...overrides,
  };
}

describe('createPurchaseInvoice / updatePurchaseInvoice', () => {
  beforeEach(() => {
    for (const fn of [findFirstInvoice, findUniqueInvoice, create, update, findFirstSupplier, deleteLines, deletePerceptions, logError]) {
      fn.mockReset();
    }
    findFirstInvoice.mockResolvedValue(null);
    findFirstSupplier.mockResolvedValue({ id: SUPPLIER_ID });
    create.mockResolvedValue({ id: 'inv-1', fullNumber: '0001-00000123' });
    update.mockResolvedValue({ id: 'inv-1', fullNumber: '0001-00000123' });
    findUniqueInvoice.mockResolvedValue({ id: 'inv-1', companyId: 'company-1', status: 'DRAFT', lines: [] });
  });

  it('guarda netos por tipo, percepciones y otherTaxes', async () => {
    await createPurchaseInvoice(
      input({
        perceptions: [{ type: 'IIBB', jurisdiction: 'Buenos Aires', rate: '3', baseAmount: '1000', amount: '30' }],
      })
    );
    const { data } = create.mock.calls[0][0];
    expect(data).toMatchObject({ netTaxed: 1000, vatAmount: 210, otherTaxes: 30, total: 1240, status: 'DRAFT' });
    expect(data.perceptions.create).toHaveLength(1);
    expect(data.lines.create[0]).toMatchObject({ lineType: 'TAXED', subtotal: 1000, vatAmount: 210, total: 1210 });
  });

  it('separa los netos no gravado y exento y no calcula IVA sobre ellos', async () => {
    await createPurchaseInvoice(
      input({
        lines: [
          { description: 'A', quantity: '1', unitCost: '1000', vatRate: '21', lineType: 'TAXED' },
          { description: 'B', quantity: '1', unitCost: '200', vatRate: '21', lineType: 'NON_TAXED' },
          { description: 'C', quantity: '1', unitCost: '300', vatRate: '0', lineType: 'EXEMPT' },
        ],
      })
    );
    const { data } = create.mock.calls[0][0];
    expect(data).toMatchObject({
      subtotal: 1500,
      netTaxed: 1000,
      netNonTaxed: 200,
      netExempt: 300,
      vatAmount: 210,
      total: 1710,
    });
  });

  it('respeta el IVA impreso de la línea al crear y al editar', async () => {
    const values = input({
      lines: [
        { description: 'A', quantity: '1', unitCost: '1000.02', vatRate: '21', lineType: 'TAXED', printedVatAmount: '210.01' },
      ],
    });
    await createPurchaseInvoice(values);
    await updatePurchaseInvoice('inv-1', values);
    for (const { data } of [create.mock.calls[0][0], update.mock.calls[0][0]]) {
      expect(data).toMatchObject({ subtotal: 1000.02, vatAmount: 210.01, total: 1210.03 });
      expect(data.lines.create[0]).toMatchObject({ vatAmount: 210.01, total: 1210.03 });
    }
  });

  it('permite una nota de crédito con el mismo número que una factura', async () => {
    await createPurchaseInvoice(input({ voucherType: 'NOTA_CREDITO_A' }));
    expect(findFirstInvoice.mock.calls[0][0].where).toMatchObject({
      voucherType: 'NOTA_CREDITO_A',
      fullNumber: '0001-00000123',
    });
  });

  it('rechaza un duplicado del mismo tipo de comprobante', async () => {
    findFirstInvoice.mockResolvedValue({ id: 'otra' });
    expect(await createPurchaseInvoice(input())).toEqual({
      ok: false,
      error: 'Ya existe una factura de este proveedor con el número 0001-00000123',
    });
    expect(logError).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('rechaza un proveedor de otra empresa', async () => {
    findFirstSupplier.mockResolvedValue(null);
    expect(await createPurchaseInvoice(input())).toEqual({ ok: false, error: 'Proveedor no encontrado' });
    expect(findFirstSupplier.mock.calls[0][0].where).toMatchObject({ id: SUPPLIER_ID, companyId: 'company-1' });
    expect(create).not.toHaveBeenCalled();
  });

  it('rechaza un input inválido (percepción con importe 0)', async () => {
    expect(
      await createPurchaseInvoice(
        input({ perceptions: [{ type: 'IVA', rate: '3', baseAmount: '100', amount: '0' }] })
      )
    ).toEqual({ ok: false, error: 'Error al crear la factura' });
    expect(create).not.toHaveBeenCalled();
  });

  it('0003 y 00003 son el mismo punto de venta', async () => {
    await createPurchaseInvoice(input({ pointOfSale: '00003' }));
    expect(create.mock.calls[0][0].data).toMatchObject({ pointOfSale: '0003', fullNumber: '0003-00000123' });
  });

  it('al editar reemplaza líneas y percepciones en la misma transacción', async () => {
    await updatePurchaseInvoice(
      'inv-1',
      input({ perceptions: [{ type: 'MUNICIPAL', rate: '1', baseAmount: '1000', amount: '10' }] })
    );
    expect(deleteLines).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
    expect(deletePerceptions).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
    const { data } = update.mock.calls[0][0];
    expect(data.perceptions.create).toHaveLength(1);
    expect(data).toMatchObject({ otherTaxes: 10, total: 1220 });
  });

  it('al editar reemplaza las percepciones (queda sin ninguna)', async () => {
    await updatePurchaseInvoice('inv-1', input({ perceptions: [] }));
    expect(deletePerceptions).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
    expect(update.mock.calls[0][0].data.perceptions.create).toHaveLength(0);
  });

  it('al editar verifica el tipo de comprobante en el control de duplicados', async () => {
    await updatePurchaseInvoice('inv-1', input({ voucherType: 'NOTA_DEBITO_A' }));
    expect(findFirstInvoice.mock.calls[0][0].where).toMatchObject({
      voucherType: 'NOTA_DEBITO_A',
      id: { not: 'inv-1' },
    });
  });

  it('al editar rechaza un proveedor de otra empresa', async () => {
    findFirstSupplier.mockResolvedValue(null);
    expect(await updatePurchaseInvoice('inv-1', input())).toEqual({ ok: false, error: 'Proveedor no encontrado' });
    expect(update).not.toHaveBeenCalled();
  });

  it('devuelven el id de la factura guardada', async () => {
    expect(await createPurchaseInvoice(input())).toEqual({ ok: true, data: { id: 'inv-1' } });
    expect(await updatePurchaseInvoice('inv-1', input())).toEqual({ ok: true, data: { id: 'inv-1' } });
  });

  it.each([
    ['otra con el mismo número', () => findFirstInvoice.mockResolvedValue({ id: 'otra' }), 'Ya existe otra factura de este proveedor con el número 0001-00000123'],
    ['no encontrada', () => findUniqueInvoice.mockResolvedValue(null), 'Factura de compra no encontrada'],
    ['ya confirmada', () => findUniqueInvoice.mockResolvedValue({ id: 'inv-1', companyId: 'company-1', status: 'CONFIRMED' }), 'No se puede editar una factura confirmada. Solo se pueden editar facturas en estado borrador.'],
  ])('al editar devuelve por qué no se pudo: %s', async (_caso, arrange, error) => {
    arrange();
    expect(await updatePurchaseInvoice('inv-1', input())).toEqual({ ok: false, error });
    expect(update).not.toHaveBeenCalled();
  });

  it('un error inesperado no llega al usuario ni registra los datos de la factura', async () => {
    const error = Object.assign(new Error('valor 71234567890123 repetido'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
    });
    create.mockRejectedValue(error);
    update.mockRejectedValue(error);
    const logged = { companyId: 'company-1', error: { name: 'PrismaClientKnownRequestError', code: 'P2002' } };

    expect(await createPurchaseInvoice(input())).toEqual({ ok: false, error: 'Error al crear la factura' });
    expect(logError).toHaveBeenLastCalledWith('Error al crear factura de compra', { data: logged });
    expect(await updatePurchaseInvoice('inv-1', input())).toEqual({ ok: false, error: 'Error al actualizar la factura' });
    expect(logError).toHaveBeenLastCalledWith('Error al actualizar factura de compra', { data: logged });
  });
});
