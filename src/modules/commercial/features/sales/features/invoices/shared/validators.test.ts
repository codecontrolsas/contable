import { describe, expect, it } from 'vitest';
import { createInvoiceSchema, invoiceFormSchema, invoiceLineSchema } from './validators';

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

describe('invoiceFormSchema: factura ya emitida', () => {
  const form = (over: Record<string, unknown> = {}) => ({
    ...invoice(undefined),
    issueDate: new Date('2026-12-08T12:00:00Z'),
    ...over,
  });
  const messages = (over: Record<string, unknown>) => {
    const result = invoiceFormSchema.safeParse(form(over));
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('la carga manual no trae número ni CAE y sigue valiendo', () => {
    expect(invoiceFormSchema.safeParse(form()).success).toBe(true);
  });

  it('pide el número y un CAE de 14 dígitos', () => {
    expect(messages({ issuedNumber: '' })).toEqual(['Ingresá el número del comprobante']);
    expect(messages({ issuedNumber: '12977', cae: '123', caeExpiryDate: new Date() })).toEqual([
      'El CAE tiene 14 dígitos',
    ]);
  });

  it('con CAE pide su vencimiento; sin CAE no', () => {
    expect(messages({ issuedNumber: '12977', cae: '70123456789012' })).toEqual([
      'Cargá el vencimiento del CAE',
    ]);
    expect(messages({ issuedNumber: '12977', cae: '' })).toEqual([]);
  });
});
