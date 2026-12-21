import { describe, expect, it } from 'vitest';
import { computeInvoiceBalance } from './invoice-balance';

const invoice = (overrides: Partial<Parameters<typeof computeInvoiceBalance>[0]> = {}) => ({
  total: 1000,
  receiptItems: [{ amount: 300 }],
  creditNoteApplicationsReceived: [{ amount: 100, creditNoteId: 'nc-1' }],
  creditDebitNotes: [],
  ...overrides,
});

describe('computeInvoiceBalance', () => {
  it('descuenta cobros y NC aplicadas', () => {
    expect(computeInvoiceBalance(invoice())).toEqual({ total: 1000, paidAmount: 400, pendingAmount: 600 });
  });

  it('cuenta una NC vinculada sin aplicación explícita, sin pasarse del saldo', () => {
    expect(
      computeInvoiceBalance(
        invoice({
          creditDebitNotes: [{ id: 'nc-2', voucherType: 'NOTA_CREDITO_A', total: 900, status: 'CONFIRMED' }],
        }),
      ),
    ).toEqual({ total: 1000, paidAmount: 1000, pendingAmount: 0 });
  });

  it('ignora la NC ya aplicada explícitamente y las anuladas', () => {
    expect(
      computeInvoiceBalance(
        invoice({
          creditDebitNotes: [
            { id: 'nc-1', voucherType: 'NOTA_CREDITO_A', total: 100, status: 'PAID' },
            { id: 'nc-3', voucherType: 'NOTA_CREDITO_A', total: 50, status: 'CANCELLED' },
          ],
        }),
      ),
    ).toEqual({ total: 1000, paidAmount: 400, pendingAmount: 600 });
  });
});
