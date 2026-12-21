import { describe, expect, it, vi } from 'vitest';

type Row = { status: string; [key: string]: unknown };
type StatusFilter = { in?: string[]; not?: string };

function matches(status: string, filter: StatusFilter) {
  return filter.in ? filter.in.includes(status) : status !== filter.not;
}

/** Base falsa que respeta el filtro de estado de la consulta. */
const invoicesOf = (rows: Row[]) =>
  vi.fn(async ({ where }: { where: { status: StatusFilter } }) =>
    rows.filter((row) => matches(row.status, where.status))
  );
const linesOf = (rows: Row[]) =>
  vi.fn(async ({ where }: { where: { invoice: { status: StatusFilter } } }) =>
    rows.flatMap((row) =>
      matches(row.status, where.invoice.status)
        ? (row.lines as object[]).map((line) => ({
            ...line,
            invoice: { voucherType: row.voucherType },
          }))
        : []
    )
  );

const party = {
  name: 'Uno',
  businessName: 'Uno',
  taxId: '30111111118',
  taxCondition: 'RESPONSABLE_INSCRIPTO',
};

const voucher = (
  id: string,
  voucherType: string,
  status: string,
  rate: number,
  net: number,
  vat: number
) => ({
  id,
  voucherType,
  status,
  fullNumber: id,
  issueDate: new Date(2026, 9, 10),
  subtotal: net,
  netTaxed: net,
  netNonTaxed: 0,
  netExempt: 0,
  otherTaxes: 0,
  total: net + vat + 10,
  cae: null,
  customer: party,
  supplier: party,
  lines: [{ lineType: 'TAXED', vatRate: rate, subtotal: net, vatAmount: vat }],
  perceptions: [{ amount: 10 }],
});

const sales = [
  voucher('invoice', 'FACTURA_A', 'PAID', 21, 1000, 210),
  voucher('credit-note', 'NOTA_CREDITO_A', 'CONFIRMED', 21, 200, 42),
  voucher('draft', 'FACTURA_A', 'DRAFT', 21, 5000, 1050),
  voucher('cancelled', 'FACTURA_A', 'CANCELLED', 21, 7000, 1470),
];
const purchases = [
  voucher('invoice', 'FACTURA_A', 'PARTIAL_PAID', 21, 400, 84),
  voucher('credit-note', 'NOTA_CREDITO_A', 'CONFIRMED', 10.5, 100, 10.5),
  voucher('draft', 'FACTURA_A', 'DRAFT', 21, 3000, 630),
];

vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesInvoice: { findMany: invoicesOf(sales) },
    salesInvoiceLine: { findMany: linesOf(sales) },
    purchaseInvoice: { findMany: invoicesOf(purchases) },
    purchaseInvoiceLine: { findMany: linesOf(purchases) },
  },
}));

const { getLibroIVAVentas, getLibroIVACompras, getIVAPositionReport } =
  await import('./actions.server');

const from = new Date(2026, 9, 1);
const to = new Date(2026, 9, 31);

describe('Libro IVA', () => {
  it('leaves drafts and cancelled invoices out', async () => {
    const ventas = await getLibroIVAVentas(from, to);
    const compras = await getLibroIVACompras(from, to);

    expect(ventas.entries.map((e) => e.id)).toEqual(['invoice', 'credit-note']);
    expect(compras.entries.map((e) => e.id)).toEqual(['invoice', 'credit-note']);
  });

  it('ventas: credit notes are negative and subtract from the totals', async () => {
    const { entries, totals } = await getLibroIVAVentas(from, to);

    expect(entries.find((e) => e.id === 'credit-note')).toMatchObject({
      netTaxed: -200,
      iva21: -42,
      perceptions: -10,
      total: -252,
    });
    expect(totals).toMatchObject({ netTaxed: 800, iva21: 168, perceptions: 0, total: 968 });
  });

  it('compras: credit notes are negative and subtract from the totals', async () => {
    const { totals } = await getLibroIVACompras(from, to);

    expect(totals).toMatchObject({ netTaxed: 300, iva21: 84, iva105: -10.5, total: 373.5 });
  });
});

describe('Posición fiscal', () => {
  it('nets credit notes and ignores drafts', async () => {
    const position = await getIVAPositionReport(from, to);

    expect(position).toMatchObject({ ivaVentas: 168, ivaCompras: 73.5, posicion: 94.5 });
  });

  it('keeps a rate that only has credit notes in the detail', async () => {
    const { detailByRate } = await getIVAPositionReport(from, to);

    expect(detailByRate).toEqual([
      {
        rate: 10.5,
        salesBase: 0,
        salesVAT: 0,
        purchasesBase: -100,
        purchasesVAT: -10.5,
        position: 10.5,
      },
      {
        rate: 21,
        salesBase: 800,
        salesVAT: 168,
        purchasesBase: 400,
        purchasesVAT: 84,
        position: 84,
      },
    ]);
  });
});
