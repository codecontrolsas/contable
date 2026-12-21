import { describe, expect, it } from 'vitest';
import {
  getInvoiceCancellationBlocker,
  releaseCreditNoteApplications,
  resolveInvoiceStatusByPaidAmount,
} from './sales-invoice-status';

type Status = 'CONFIRMED' | 'PARTIAL_PAID' | 'PAID' | 'CANCELLED';

/** Base en memoria con lo que usa la función: facturas, cobros y NC aplicadas */
function makeDb(seed: {
  invoices: Array<{ id: string; total: number; status: Status; voucherType: string }>;
  applications: Array<{ creditNoteId: string; invoiceId: string; amount: number }>;
  receipts?: Array<{ invoiceId: string; amount: number }>;
}) {
  const invoices = new Map(seed.invoices.map((invoice) => [invoice.id, { ...invoice }]));
  let applications = [...seed.applications];
  const sum = (rows: Array<{ amount: number }>) => ({ _sum: { amount: rows.reduce((s, r) => s + r.amount, 0) } });
  type Where = { creditNoteId?: string; invoiceId?: string; OR?: Array<{ creditNoteId?: string; invoiceId?: string }> };
  const matches = (where: Where) => (a: { creditNoteId: string; invoiceId: string }): boolean =>
    where.OR
      ? where.OR.some((w) => matches(w)(a))
      : (!where.creditNoteId || a.creditNoteId === where.creditNoteId) &&
        (!where.invoiceId || a.invoiceId === where.invoiceId);

  const tx = {
    salesCreditNoteApplication: {
      findMany: async ({ where }: { where: Where }) => applications.filter(matches(where)),
      deleteMany: async ({ where }: { where: Where }) => {
        applications = applications.filter((a) => !matches(where)(a));
      },
      aggregate: async ({ where }: { where: Where }) => sum(applications.filter(matches(where))),
    },
    receiptItem: {
      aggregate: async ({ where }: { where: { invoiceId: string } }) =>
        sum((seed.receipts ?? []).filter((r) => r.invoiceId === where.invoiceId)),
    },
    salesInvoice: {
      findUnique: async ({ where }: { where: { id: string } }) => invoices.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { status: Status } }) => {
        invoices.get(where.id)!.status = data.status;
      },
    },
  };
  return { tx: tx as never, status: (id: string) => invoices.get(id)!.status, applications: () => applications };
}

describe('releaseCreditNoteApplications', () => {
  it('al anular una NC, la factura que había compensado vuelve a quedar pendiente', async () => {
    const db = makeDb({
      invoices: [
        { id: 'nc', total: 100, status: 'CANCELLED', voucherType: 'NOTA_CREDITO_A' },
        { id: 'fc', total: 100, status: 'PAID', voucherType: 'FACTURA_A' },
      ],
      applications: [{ creditNoteId: 'nc', invoiceId: 'fc', amount: 100 }],
    });
    await releaseCreditNoteApplications(db.tx, 'nc');
    expect(db.status('fc')).toBe('CONFIRMED');
    expect(db.applications()).toEqual([]);
    expect(db.status('nc')).toBe('CANCELLED');
  });

  it('conserva lo cobrado con recibos', async () => {
    const db = makeDb({
      invoices: [
        { id: 'nc', total: 40, status: 'CANCELLED', voucherType: 'NOTA_CREDITO_A' },
        { id: 'fc', total: 100, status: 'PAID', voucherType: 'FACTURA_A' },
      ],
      applications: [{ creditNoteId: 'nc', invoiceId: 'fc', amount: 40 }],
      receipts: [{ invoiceId: 'fc', amount: 60 }],
    });
    await releaseCreditNoteApplications(db.tx, 'nc');
    expect(db.status('fc')).toBe('PARTIAL_PAID');
  });

  it('al anular una factura, la NC que la compensaba queda disponible', async () => {
    const db = makeDb({
      invoices: [
        { id: 'nc', total: 100, status: 'PAID', voucherType: 'NOTA_CREDITO_A' },
        { id: 'fc1', total: 60, status: 'CANCELLED', voucherType: 'FACTURA_A' },
        { id: 'fc2', total: 40, status: 'PAID', voucherType: 'FACTURA_A' },
      ],
      applications: [
        { creditNoteId: 'nc', invoiceId: 'fc1', amount: 60 },
        { creditNoteId: 'nc', invoiceId: 'fc2', amount: 40 },
      ],
    });
    await releaseCreditNoteApplications(db.tx, 'fc1');
    expect(db.status('nc')).toBe('PARTIAL_PAID');
    expect(db.status('fc2')).toBe('PAID');
    expect(db.status('fc1')).toBe('CANCELLED');
  });
});

describe('getInvoiceCancellationBlocker', () => {
  it('bloquea si tiene cobros confirmados y dice cuáles', () => {
    expect(getInvoiceCancellationBlocker(['R-00001', 'R-00002', 'R-00001'])).toBe(
      'No se puede anular: tiene cobros registrados (R-00001, R-00002). Anulá primero esos recibos desde Tesorería → Recibos.'
    );
  });

  it('no bloquea sin cobros', () => {
    expect(getInvoiceCancellationBlocker([])).toBeNull();
  });
});

describe('resolveInvoiceStatusByPaidAmount', () => {
  it('queda cobrada si lo pagado cubre el total', () => {
    expect(resolveInvoiceStatusByPaidAmount(1000, 1000)).toBe('PAID');
  });

  it('queda parcialmente cobrada si quedó un pago menor al total', () => {
    expect(resolveInvoiceStatusByPaidAmount(1000, 400)).toBe('PARTIAL_PAID');
  });

  it('vuelve a confirmada (pendiente) si no queda nada cobrado', () => {
    expect(resolveInvoiceStatusByPaidAmount(1000, 0)).toBe('CONFIRMED');
  });
});

describe('resolveInvoiceStatusByPaidAmount - centavos', () => {
  it('queda cobrada aunque la suma en punto flotante quede apenas por debajo del total', () => {
    // 2558.39 + 927.18 = 3485.5699999... en punto flotante
    expect(resolveInvoiceStatusByPaidAmount(3485.57, 2558.39 + 927.18)).toBe('PAID');
  });
});
