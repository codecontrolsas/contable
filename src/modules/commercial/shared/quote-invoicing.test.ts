import { describe, expect, it } from 'vitest';
import {
  invoicedQtyCountError,
  isQuoteFullyInvoiced,
  nextQuoteStatusAfterInvoicing,
  pendingToInvoice,
  prorateDiscountAmount,
  staleDraftError,
  quoteLineInvoiceError,
  type QuoteLineBillingState,
} from './quote-invoicing';
import type { QuoteStatus } from '@/generated/prisma/enums';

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
  it('partial invoices add up exactly to the whole discount', () => {
    const first = prorateDiscountAmount(100, 1, 3, 0);
    const second = prorateDiscountAmount(100, 1, 3, 1);
    const third = prorateDiscountAmount(100, 1, 3, 2);
    expect([first, second, third]).toEqual([33.33, 33.34, 33.33]);
    expect(Math.round(((first ?? 0) + (second ?? 0) + (third ?? 0)) * 100) / 100).toBe(100);
  });
});

describe('quoteLineInvoiceError', () => {
  const ctx = { companyId: 'c1', customerId: 'cust1', currency: 'USD' };
  const quote: { companyId: string; contractorId: string; status: QuoteStatus; number: string; currency: string } = {
    companyId: 'c1',
    contractorId: 'cust1',
    status: 'ACCEPTED',
    number: 'PRE-0007',
    currency: 'USD',
  };
  const check = (
    overrides: Partial<typeof quote> = {},
    line: QuoteLineBillingState = fixed(12, 0),
    requestedQty = 1,
    productId = 'p1',
  ) =>
    quoteLineInvoiceError(
      { quote: { ...quote, ...overrides }, line: { ...line, productId: 'p1' }, requestedQty, productId },
      ctx,
    );

  it('rejects line from other customer', () => {
    expect(check({ contractorId: 'other' })).toBe('La línea del presupuesto PRE-0007 no corresponde a este cliente');
  });
  it('line from other company looks not found and hides its number', () => {
    expect(check({ companyId: 'c2' })).toBe('Línea de presupuesto no encontrada');
  });
  it('rejects quote not accepted', () => {
    expect(check({ status: 'COMPLETED' })).toBe(
      'El presupuesto PRE-0007 no está aceptado: quitá esa línea o reabrí el presupuesto con una nueva versión',
    );
  });
  it('rejects a different product than the quote line', () => {
    expect(check({}, fixed(12, 0), 1, 'p2')).toBe(
      'El producto de la línea no coincide con el del presupuesto PRE-0007',
    );
  });
  it('rejects an invoice in another currency than the quote', () => {
    expect(check({ currency: 'ARS' })).toBe('La factura no está en la moneda del presupuesto PRE-0007');
  });
  it('rejects quantity above pending', () => {
    expect(check({}, fixed(12, 11), 2)).toBe('La cantidad supera lo pendiente del presupuesto PRE-0007 (1)');
  });
  it('allows any quantity on consumption line', () => {
    expect(check({}, consumption(10), 37.5)).toBeNull();
  });
  it('allows exact pending', () => {
    expect(check({}, fixed(12, 8), 4)).toBeNull();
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

describe('staleDraftError', () => {
  const savedAt = new Date('2026-12-08T10:00:00Z');
  it('rejects a draft saved before a new version of its quote', () => {
    expect(
      staleDraftError(savedAt, [{ quoteNumber: 'PRE-0007', createdAt: new Date('2026-12-08T11:00:00Z') }]),
    ).toBe(
      'El presupuesto PRE-0007 tiene una versión nueva desde que se guardó este borrador: revisá los precios y guardá el borrador antes de confirmar',
    );
  });
  it('allows a draft saved after the last version', () => {
    expect(
      staleDraftError(savedAt, [{ quoteNumber: 'PRE-0007', createdAt: new Date('2026-12-08T09:00:00Z') }]),
    ).toBeNull();
  });
  it('allows a draft when the quote has no versions', () => {
    expect(staleDraftError(savedAt, [])).toBeNull();
  });
});
