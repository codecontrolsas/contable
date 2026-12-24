import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type Row = Record<string, unknown> & { status: string };
type Query = {
  where: {
    status?: { in?: string[] };
    voucherType?: { notIn?: string[] };
    invoice?: Query['where'];
  };
  select: Record<string, unknown>;
  take?: number;
};
type ItemsQuery = { where?: Record<string, { status?: string | { not?: string } }> };

const db = vi.hoisted(() => ({
  sales: [] as unknown[],
  purchases: [] as unknown[],
  expenses: [] as unknown[],
}));

function visible(row: Row, where: Query['where']) {
  if (where.status?.in && !where.status.in.includes(row.status)) return false;
  return !where.voucherType?.notIn?.includes(row.voucherType as string);
}

/** Aplica el filtro por estado del recibo u orden de pago que pide la consulta. */
function paymentsOf(items: { amount: number; status: string }[], query: ItemsQuery) {
  const status = Object.values(query.where ?? {})[0]?.status;
  return items.filter((item) => {
    if (status === undefined) return true;
    return typeof status === 'string' ? item.status === status : item.status !== status.not;
  });
}

/** Base falsa que respeta los filtros de estado, tipo de comprobante y pagos. */
const tableOf = (key: 'sales' | 'purchases' | 'expenses') =>
  vi.fn(async ({ where, select, take }: Query) =>
    (db[key] as Row[])
      .filter((row) => visible(row, where))
      .slice(0, take)
      .map((row) => {
        const copy = { ...row };
        for (const relation of ['receiptItems', 'paymentOrderItems']) {
          if (!row[relation] || !select[relation]) continue;
          copy[relation] = paymentsOf(
            row[relation] as { amount: number; status: string }[],
            select[relation] as ItemsQuery
          );
        }
        return copy;
      })
  );

vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesInvoice: { findMany: tableOf('sales') },
    purchaseInvoice: { findMany: tableOf('purchases') },
    expense: { findMany: tableOf('expenses') },
    product: { findMany: vi.fn(async () => []) },
    bankAccount: { findMany: vi.fn(async () => []) },
    salesInvoiceLine: {
      findMany: vi.fn(async ({ where }: Query) =>
        (db.sales as Row[])
          .filter((row) => visible(row, where.invoice!))
          .flatMap((row) =>
            (row.lines as object[]).map((line) => ({
              ...line,
              invoice: { voucherType: row.voucherType },
            }))
          )
      ),
    },
  },
}));

const actions = await import('./actions.server');

const PERIOD = '2026-10';

const document = (fullNumber: string, voucherType: string, total: number, extra: object = {}) => ({
  id: fullNumber,
  fullNumber,
  voucherType,
  status: 'CONFIRMED',
  total,
  issueDate: new Date(2026, 9, 15),
  dueDate: new Date(2026, 9, 20),
  customerId: 'c1',
  customer: { name: 'Cliente Uno', taxId: '30-11111111-8' },
  supplierId: 's1',
  supplier: { businessName: 'Proveedor Uno', taxId: '30-22222222-3' },
  receiptItems: [],
  paymentOrderItems: [],
  creditNoteApplicationsReceived: [],
  creditDebitNotes: [],
  lines: [],
  ...extra,
});

const line = (productId: string, quantity: number, total: number) => ({
  productId,
  quantity,
  total,
  product: { code: productId, name: productId },
});

beforeEach(() => {
  db.sales = [];
  db.purchases = [];
  db.expenses = [];
});

describe('dashboard totals with credit notes', () => {
  beforeEach(() => {
    db.sales = [document('F-1', 'FACTURA_A', 1000), document('NC-1', 'NOTA_CREDITO_A', 200)];
    db.purchases = [document('F-2', 'FACTURA_A', 600), document('NC-2', 'NOTA_CREDITO_A', 100)];
  });

  it('subtracts credit notes from monthly sales and purchases without counting them as invoices', async () => {
    const kpis = await actions.getDashboardKPIs(PERIOD);

    expect(kpis.salesThisMonth).toEqual({ total: 800, count: 1 });
    expect(kpis.purchasesThisMonth).toEqual({ total: 500, count: 1 });
  });

  it('subtracts credit notes from the sales and purchases trends', async () => {
    expect((await actions.getSalesTrend(PERIOD, 1))[0].total).toBe(800);
    expect((await actions.getPurchasesTrend(PERIOD, 1))[0].total).toBe(500);
  });

  it('subtracts credit notes from profitability', async () => {
    db.expenses = [{ status: 'PAID', date: new Date(2026, 9, 5), amount: 50 }];

    const [month] = await actions.getProfitabilityTrend(PERIOD, undefined, 1);

    expect(month).toMatchObject({ sales: 800, purchases: 500, expenses: 50, profit: 250 });
  });

  it('subtracts credit notes from weekly sales', async () => {
    db.sales = [
      document('F-1', 'FACTURA_A', 1000, { issueDate: new Date() }),
      document('NC-1', 'NOTA_CREDITO_A', 200, { issueDate: new Date() }),
    ];

    const week = await actions.getWeeklySalesComparison();

    expect(week.reduce((sum, day) => sum + day.currentWeek, 0)).toBe(800);
  });

  it('subtracts returned units from top products and drops fully returned ones', async () => {
    db.sales = [
      document('F-1', 'FACTURA_A', 1500, { lines: [line('p1', 10, 1000), line('p2', 5, 500)] }),
      document('NC-1', 'NOTA_CREDITO_A', 700, { lines: [line('p1', 2, 200), line('p2', 5, 500)] }),
    ];

    expect(await actions.getTopSellingProducts()).toEqual([
      { code: 'p1', name: 'p1', totalQty: 8, totalAmount: 800 },
    ]);
  });
});

describe('dashboard pending balances', () => {
  /** 1000 - 300 cobrado - 100 de NC aplicada = 600. El pago anulado y el borrador no cuentan. */
  const settlements = [
    { amount: 300, status: 'CONFIRMED' },
    { amount: 250, status: 'CANCELLED' },
    { amount: 150, status: 'DRAFT' },
  ];
  const partial = {
    status: 'PARTIAL_PAID',
    receiptItems: settlements,
    paymentOrderItems: settlements,
    creditNoteApplicationsReceived: [{ amount: 100, creditNoteId: 'NC-1' }],
  };
  /** Cubierta por una NC vinculada: ya no se debe nada. */
  const settled = {
    creditDebitNotes: [
      { id: 'NC-9', voucherType: 'NOTA_CREDITO_A', total: 400, status: 'CONFIRMED' },
    ],
  };

  beforeEach(() => {
    db.sales = [document('V-0', 'FACTURA_A', 400, settled), document('V-1', 'FACTURA_A', 1000, partial)];
    db.purchases = [
      document('C-0', 'FACTURA_A', 400, settled),
      document('C-1', 'FACTURA_A', 1000, partial),
    ];
    db.expenses = [
      {
        status: 'PARTIAL_PAID',
        fullNumber: 'G-1',
        description: 'Alquiler',
        amount: 500,
        date: new Date(2026, 9, 5),
        dueDate: new Date(2026, 9, 10),
        paymentOrderItems: [
          { amount: 200, status: 'CONFIRMED' },
          { amount: 100, status: 'CANCELLED' },
        ],
      },
    ];
  });

  it('reports what is left to collect and to pay, not the invoice totals', async () => {
    const kpis = await actions.getDashboardKPIs(PERIOD);

    expect(kpis.pendingReceivables).toEqual({ total: 600, count: 1 });
    expect(kpis.pendingPayables).toEqual({ total: 900, count: 2 });
  });

  it('shows the outstanding balance in overdue alerts and skips settled invoices', async () => {
    const alerts = await actions.getRecentAlerts(PERIOD);

    expect(alerts.map(({ type, amount }) => [type, amount])).toEqual([
      ['overdue_expense', 300],
      ['overdue_receivable', 600],
      ['overdue_payable', 600],
    ]);
  });

  it('does not let settled invoices push real alerts out of the list', async () => {
    db.sales = [
      ...Array.from({ length: 5 }, (_, i) => document(`V-S${i}`, 'FACTURA_A', 400, settled)),
      document('V-1', 'FACTURA_A', 1000, partial),
    ];

    const alerts = await actions.getRecentAlerts(PERIOD);

    expect(alerts.filter((alert) => alert.type === 'overdue_receivable')).toHaveLength(1);
  });

  it('shows the outstanding balance in upcoming due dates and skips settled invoices', async () => {
    const items = await actions.getUpcomingDueDates();

    expect(items.map(({ number, total }) => [number, total])).toEqual([
      ['V-1', 600],
      ['C-1', 600],
    ]);
  });

  it('discounts confirmed payments and credit notes from customer and supplier debts', async () => {
    expect(await actions.getTopClientDebts()).toEqual([
      { name: 'Cliente Uno', taxId: '30-11111111-8', totalDebt: 600, invoiceCount: 1 },
    ]);
    expect(await actions.getTopSupplierDebts()).toEqual([
      { name: 'Proveedor Uno', taxId: '30-22222222-3', totalDebt: 600, invoiceCount: 1 },
    ]);
  });
});
