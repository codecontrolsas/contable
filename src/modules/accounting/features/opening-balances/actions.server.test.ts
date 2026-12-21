import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpeningPurchaseInvoiceInput } from './validators';

const SUPPLIER_ID = '11111111-1111-4111-8111-111111111111';

const findFirstInvoice = vi.fn();
const findUniqueSupplier = vi.fn();
const createInvoice = vi.fn();

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../shared/utils', () => ({ revalidateAccountingRoutes: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    purchaseInvoice: { findFirst: findFirstInvoice, create: createInvoice },
    supplier: { findUnique: findUniqueSupplier },
  },
}));

const { createOpeningPurchaseInvoice } = await import('./actions.server');

const input = (pointOfSale: string): OpeningPurchaseInvoiceInput => ({
  supplierId: SUPPLIER_ID,
  voucherType: 'FACTURA_A',
  pointOfSale,
  number: '1',
  issueDate: new Date('2026-01-01T03:00:00Z'),
  total: 1210,
});

describe('createOpeningPurchaseInvoice: punto de venta', () => {
  beforeEach(() => {
    for (const fn of [findFirstInvoice, findUniqueSupplier, createInvoice]) fn.mockReset();
    findFirstInvoice.mockResolvedValue(null);
    findUniqueSupplier.mockResolvedValue({ companyId: 'company-1' });
    createInvoice.mockResolvedValue({ id: 'inv-1', fullNumber: '0003-00000001' });
  });

  it.each(['00003', '3', '0003'])('%s se busca y se guarda como 0003', async (pointOfSale) => {
    await createOpeningPurchaseInvoice(input(pointOfSale));
    expect(findFirstInvoice.mock.calls[0][0].where).toMatchObject({ fullNumber: '0003-00000001' });
    expect(createInvoice.mock.calls[0][0].data).toMatchObject({
      pointOfSale: '0003',
      fullNumber: '0003-00000001',
    });
  });

  it.each(['00003', '3'])('%s choca con la factura ya cargada como 0003', async (pointOfSale) => {
    findFirstInvoice.mockImplementation(async ({ where }: { where: { fullNumber: string } }) =>
      where.fullNumber === '0003-00000001' ? { id: 'existente' } : null
    );
    await expect(createOpeningPurchaseInvoice(input(pointOfSale))).rejects.toThrow(
      'Ya existe una factura de compra N° 0003-00000001 para este proveedor'
    );
    expect(createInvoice).not.toHaveBeenCalled();
  });
});
