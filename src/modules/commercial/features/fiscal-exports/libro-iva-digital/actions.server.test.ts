import { describe, expect, it, vi } from 'vitest';

type Query = { where: { status: string | { in: string[] } } };

const invoice = (number: number, status: string, taxId: string | null) => ({
  status,
  voucherType: 'FACTURA_A',
  number,
  issueDate: new Date(2026, 9, 10),
  total: 121,
  netTaxed: 100,
  netNonTaxed: 0,
  netExempt: 0,
  vatAmount: 21,
  otherTaxes: 0,
  pointOfSale: { number: 1 },
  customer: { name: 'Cliente', taxId, taxCondition: 'RESPONSABLE_INSCRIPTO' },
  supplier: { businessName: 'Proveedor', tradeName: null, taxId },
  lines: [{ lineType: 'TAXED', vatRate: 21, vatAmount: 21, subtotal: 100 }],
  perceptions: [],
});

const rows = [
  invoice(1, 'CONFIRMED', '30-11111111-8'),
  invoice(2, 'PAID', '30111111118'),
  invoice(3, 'PARTIAL_PAID', '12.345.678'),
  invoice(4, 'DRAFT', '30-11111111-8'),
  invoice(5, 'CANCELLED', '30-11111111-8'),
];

const findMany = (map: (row: (typeof rows)[number]) => object) =>
  vi.fn(async ({ where: { status } }: Query) =>
    rows
      .filter((row) => (typeof status === 'string' ? row.status === status : status.in.includes(row.status)))
      .map(map)
  );

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesInvoice: { findMany: findMany((row) => row) },
    purchaseInvoice: {
      findMany: findMany((row) => ({ ...row, number: String(row.number), pointOfSale: '1' })),
    },
  },
}));

const { generateLibroIVADigital } = await import('./actions.server');

/** Código (2) y número (20) de documento, a partir de la posición donde empieza el código. */
const documentsOf = (content: string, start: number) =>
  content.split('\r\n').map((row) => [row.slice(start, start + 2), Number(row.slice(start + 2, start + 22))]);

describe('generateLibroIVADigital', () => {
  it('includes paid and partially paid invoices, and leaves out drafts and cancelled ones', async () => {
    const result = await generateLibroIVADigital(2026, 10);

    expect(result.ventas.registros).toBe(3);
    expect(result.compras.registros).toBe(3);
  });

  it('identifies a CUIT whether or not it is stored with dashes', async () => {
    const result = await generateLibroIVADigital(2026, 10);
    const expected = [
      ['80', 30111111118],
      ['80', 30111111118],
      ['96', 12345678],
    ];

    expect(documentsOf(result.ventas.cabecera, 56)).toEqual(expected);
    expect(documentsOf(result.compras.cabecera, 52)).toEqual(expected);
  });
});
