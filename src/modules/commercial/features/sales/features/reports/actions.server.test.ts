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

const voucher = (id: string, voucherType: string, quantity: number, net: number, vat: number) => ({
  id,
  voucherType,
  status: 'CONFIRMED',
  fullNumber: id,
  issueDate: new Date(2026, 9, 10),
  subtotal: net,
  vatAmount: vat,
  total: net + vat,
  cae: null,
  customerId: 'c1',
  customer: { name: 'Cliente Uno', taxId: '30111111118', taxCondition: 'RESPONSABLE_INSCRIPTO' },
  lines: [
    {
      productId: 'p1',
      description: 'Filtro',
      product: { code: 'P1', name: 'Filtro', unitOfMeasure: 'UN' },
      quantity,
      vatRate: 21,
      subtotal: net,
      vatAmount: vat,
      total: net + vat,
    },
  ],
});

const rows = [
  voucher('invoice', 'FACTURA_A', 10, 1000, 210),
  voucher('credit-note', 'NOTA_CREDITO_A', 2, 200, 42),
  voucher('debit-note', 'NOTA_DEBITO_A', 1, 100, 21),
];

vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesInvoice: { findMany: invoicesOf(rows) },
    salesInvoiceLine: { findMany: linesOf(rows) },
  },
}));

const { getSalesByPeriod, getSalesByProduct, getVATSalesBook } = await import('./actions.server');

const from = new Date(2026, 9, 1);
const to = new Date(2026, 9, 31);

describe('sales reports with credit notes', () => {
  it('by period: credit notes are listed as negative and subtract from the totals', async () => {
    const { invoices, totals } = await getSalesByPeriod(from, to);

    expect(invoices.find((inv) => inv.id === 'credit-note')).toMatchObject({
      subtotal: -200,
      vatAmount: -42,
      total: -242,
    });
    expect(totals).toEqual({ subtotal: 900, vatAmount: 189, total: 1089, count: 3 });
  });

  it('by product: credit notes subtract units and amounts', async () => {
    const { salesByProduct } = await getSalesByProduct(from, to);

    expect(salesByProduct).toHaveLength(1);
    expect(salesByProduct[0]).toMatchObject({
      quantity: 9,
      subtotal: 900,
      vatAmount: 189,
      total: 1089,
    });
  });

  it('VAT book: credit notes subtract from the totals and from the summary by rate', async () => {
    const { vatBook, totals, vatSummary } = await getVATSalesBook(from, to);

    expect(vatBook.find((inv) => inv.id === 'credit-note')).toMatchObject({
      subtotal: -200,
      vatAmount: -42,
      total: -242,
    });
    expect(totals).toMatchObject({ subtotal: 900, vatAmount: 189, total: 1089 });
    expect(vatSummary).toEqual([{ rate: 21, base: 900, amount: 189 }]);
  });
});
