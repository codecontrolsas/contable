import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SUPPLIER_ID = 'sup-1';
const CUIT = '30444444440';

const findSuppliers = vi.fn();
const findLastSupplier = vi.fn();
const findInvoices = vi.fn();
const createInvoice = vi.fn();

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    supplier: { findMany: findSuppliers, findFirst: findLastSupplier, create: vi.fn() },
    purchaseInvoice: { findMany: findInvoices, create: createInvoice },
  },
}));

const { importPurchaseInvoicesFromAFIP } = await import('./afip-import.server');

/** Archivo como el de "Mis Comprobantes Recibidos": título, encabezados y una fila por comprobante. */
async function afipFile(pointsOfSale: (string | number)[]): Promise<number[]> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Comprobantes');
  sheet.addRow(['Mis Comprobantes Recibidos']);
  sheet.addRow(['Fecha', 'Tipo', 'Punto de Venta', 'Número Desde']);
  for (const pointOfSale of pointsOfSale) {
    const row = new Array<ExcelJS.CellValue>(30).fill(null);
    row[0] = new Date('2026-03-05T12:00:00Z');
    row[1] = '1 - Factura A';
    row[2] = pointOfSale;
    row[3] = 1;
    row[7] = CUIT;
    row[8] = 'Proveedor de Prueba SA';
    row[20] = 210; // IVA 21%
    row[21] = 1000; // Neto gravado 21%
    row[24] = 1000; // Neto gravado total
    row[28] = 210; // Total IVA
    row[29] = 1210; // Importe total
    sheet.addRow(row);
  }
  return Array.from(new Uint8Array(await workbook.xlsx.writeBuffer()));
}

describe('importPurchaseInvoicesFromAFIP: duplicados', () => {
  beforeEach(() => {
    for (const fn of [findSuppliers, findLastSupplier, findInvoices, createInvoice]) fn.mockReset();
    findSuppliers.mockResolvedValue([{ id: SUPPLIER_ID, taxId: CUIT }]);
    findLastSupplier.mockResolvedValue(null);
    findInvoices.mockResolvedValue([]);
    createInvoice.mockResolvedValue({ id: 'inv-1' });
  });

  it.each(['00003', '3', '0003', 3])(
    'el punto de venta %s es la misma factura que una ya cargada como 0003',
    async (pointOfSale) => {
      findInvoices.mockResolvedValue([
        { supplierId: SUPPLIER_ID, voucherType: 'FACTURA_A', fullNumber: '0003-00000001' },
      ]);
      const result = await importPurchaseInvoicesFromAFIP(await afipFile([pointOfSale]));
      expect(result).toMatchObject({ imported: 0, skipped: 1, errors: [] });
      expect(createInvoice).not.toHaveBeenCalled();
    }
  );

  it('en el mismo archivo, 3 y 00003 son la misma factura y se guarda con 0003', async () => {
    const result = await importPurchaseInvoicesFromAFIP(await afipFile(['3', '00003']));
    expect(result).toMatchObject({ imported: 1, skipped: 1, errors: [] });
    expect(createInvoice.mock.calls[0][0].data).toMatchObject({
      pointOfSale: '0003',
      fullNumber: '0003-00000001',
    });
  });
});
