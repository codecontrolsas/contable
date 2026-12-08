import { describe, expect, it } from 'vitest';
import {
  invoicedQtyCountError,
  isQuoteFullyInvoiced,
  nextQuoteStatusAfterInvoicing,
  pendingToInvoice,
  prorateDiscountAmount,
  quoteLineInvoiceError,
  type QuoteLineBillingState,
} from './quote-invoicing';

const fixed = (quantity: number, invoicedQty: number): QuoteLineBillingState => ({
  billingMode: 'FIXED',
  quantity,
  invoicedQty,
});
const consumption = (invoicedQty = 0): QuoteLineBillingState => ({
  billingMode: 'CONSUMPTION',
  quantity: 0,
  invoicedQty,
});

describe('pendingToInvoice', () => {
  it('pending of fixed line', () => {
    expect(pendingToInvoice(fixed(12, 8))).toBe(4);
  });
  it('pending of consumption line is null', () => {
    expect(pendingToInvoice(consumption(37))).toBeNull();
  });
  it('pending tolerates float noise', () => {
    expect(pendingToInvoice(fixed(12, 11.9999999))).toBe(0);
  });
});

describe('isQuoteFullyInvoiced', () => {
  it('quote with consumption line never fully invoiced', () => {
    expect(isQuoteFullyInvoiced([fixed(12, 12), consumption(40)])).toBe(false);
  });
  it('fixed-only quote fully invoiced', () => {
    expect(isQuoteFullyInvoiced([fixed(12, 12), fixed(2, 2)])).toBe(true);
  });
});

describe('nextQuoteStatusAfterInvoicing', () => {
  it('accepted becomes completed when fully invoiced', () => {
    expect(nextQuoteStatusAfterInvoicing('ACCEPTED', false, [fixed(2, 2)])).toBe('COMPLETED');
  });
  it('auto-completed reopens when invoice cancelled', () => {
    expect(nextQuoteStatusAfterInvoicing('COMPLETED', false, [fixed(2, 1)])).toBe('ACCEPTED');
  });
  it('manually closed stays completed', () => {
    expect(nextQuoteStatusAfterInvoicing('COMPLETED', true, [fixed(2, 1)])).toBe('COMPLETED');
  });
  it('expired stays expired', () => {
    expect(nextQuoteStatusAfterInvoicing('EXPIRED', false, [fixed(2, 2)])).toBe('EXPIRED');
  });
  it('accepted with consumption line stays accepted', () => {
    expect(nextQuoteStatusAfterInvoicing('ACCEPTED', false, [fixed(2, 2), consumption(5)])).toBe(
      'ACCEPTED',
    );
  });
});

describe('prorateDiscountAmount', () => {
  it('prorates discount amount', () => {
    expect(prorateDiscountAmount(100, 1, 12)).toBe(8.33);
  });
  it('no discount gives null', () => {
    expect(prorateDiscountAmount(null, 1, 12)).toBeNull();
    expect(prorateDiscountAmount(0, 1, 12)).toBeNull();
  });
  it('no sold quantity gives null', () => {
    expect(prorateDiscountAmount(100, 1, 0)).toBeNull();
  });
});

describe('quoteLineInvoiceError', () => {
  const ctx = { companyId: 'c1', customerId: 'cust1' };
  const quote = { companyId: 'c1', contractorId: 'cust1', status: 'ACCEPTED' as const, number: 'PRE-0007' };

  it('rejects line from other customer', () => {
    expect(
      quoteLineInvoiceError({ quote: { ...quote, contractorId: 'other' }, line: fixed(12, 0), requestedQty: 1 }, ctx),
    ).toBe('La línea del presupuesto PRE-0007 no corresponde a este cliente');
  });
  it('rejects line from other company', () => {
    expect(
      quoteLineInvoiceError({ quote: { ...quote, companyId: 'c2' }, line: fixed(12, 0), requestedQty: 1 }, ctx),
    ).toBe('La línea del presupuesto PRE-0007 no corresponde a este cliente');
  });
  it('rejects quote not accepted', () => {
    expect(
      quoteLineInvoiceError({ quote: { ...quote, status: 'COMPLETED' }, line: fixed(12, 0), requestedQty: 1 }, ctx),
    ).toBe(
      'El presupuesto PRE-0007 no está aceptado: quitá esa línea o reabrí el presupuesto con una nueva versión',
    );
  });
  it('rejects quantity above pending', () => {
    expect(quoteLineInvoiceError({ quote, line: fixed(12, 11), requestedQty: 2 }, ctx)).toBe(
      'La cantidad supera lo pendiente del presupuesto PRE-0007 (1)',
    );
  });
  it('allows any quantity on consumption line', () => {
    expect(quoteLineInvoiceError({ quote, line: consumption(10), requestedQty: 37.5 }, ctx)).toBeNull();
  });
  it('allows exact pending', () => {
    expect(quoteLineInvoiceError({ quote, line: fixed(12, 8), requestedQty: 4 }, ctx)).toBeNull();
  });
});

describe('invoicedQtyCountError', () => {
  it('rejects fixed line counted above sold quantity', () => {
    expect(invoicedQtyCountError({ ...fixed(12, 13), quoteNumber: 'PRE-0007' })).toBe(
      'La cantidad supera lo pendiente del presupuesto PRE-0007',
    );
  });
  it('allows fixed line exactly at sold quantity', () => {
    expect(invoicedQtyCountError({ ...fixed(12, 12), quoteNumber: 'PRE-0007' })).toBeNull();
  });
  it('rejects negative invoiced quantity after a cancellation', () => {
    expect(invoicedQtyCountError({ ...consumption(-1), quoteNumber: 'PRE-0007' })).toBe(
      'Lo facturado del presupuesto PRE-0007 no puede quedar negativo',
    );
  });
  it('allows any consumption count', () => {
    expect(invoicedQtyCountError({ ...consumption(500), quoteNumber: 'PRE-0007' })).toBeNull();
  });
});
