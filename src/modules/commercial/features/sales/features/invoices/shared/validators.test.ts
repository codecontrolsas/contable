import { describe, expect, it } from 'vitest';
import { createInvoiceSchema, invoiceLineSchema } from './validators';

const QUOTE_LINE_ID = '33333333-3333-4333-8333-333333333333';

const invoice = (quoteLineId: string | undefined) => ({
  customerId: '22222222-2222-4222-8222-222222222222',
  pointOfSaleId: '44444444-4444-4444-8444-444444444444',
  voucherType: 'FACTURA_A',
  issueDate: '2026-12-08',
  currency: 'ARS',
  lines: [
    {
      productId: '11111111-1111-4111-8111-111111111111',
      description: 'Abono mensual',
      quantity: '1',
      unitPrice: '560',
      vatRate: '21',
      quoteLineId,
    },
  ],
});

describe('createInvoiceSchema quoteLineId', () => {
  it('createInvoiceSchema keeps quoteLineId', () => {
    const parsed = createInvoiceSchema.parse(invoice(QUOTE_LINE_ID));
    expect(parsed.lines[0].quoteLineId).toBe(QUOTE_LINE_ID);
  });

  it('empty quoteLineId becomes null', () => {
    expect(createInvoiceSchema.parse(invoice('')).lines[0].quoteLineId).toBeNull();
    expect(createInvoiceSchema.parse(invoice(undefined)).lines[0].quoteLineId).toBeNull();
  });

  it('form line accepts quoteLineId', () => {
    const result = invoiceLineSchema.safeParse({ ...invoice(QUOTE_LINE_ID).lines[0] });
    expect(result.success && result.data.quoteLineId).toBe(QUOTE_LINE_ID);
  });
});
