import { describe, expect, it } from 'vitest';
import {
  pendingLineBlocker,
  pendingLineToInvoiceLine,
  type PendingQuoteLine,
} from './quote-line-to-invoice';

const base: PendingQuoteLine = {
  quoteLineId: '33333333-3333-4333-8333-333333333333',
  quoteId: 'q1',
  quoteNumber: 'PRE-0007',
  quoteVersion: 1,
  currency: 'USD',
  hasGlobalDiscount: false,
  productId: 'p1',
  description: 'Abono mensual',
  billingMode: 'FIXED',
  quantity: 12,
  invoicedQty: 8,
  pending: 4,
  unitPrice: 560,
  vatRate: 21,
  discountPercent: null,
  discountAmount: null,
};

const hours: PendingQuoteLine = {
  ...base,
  quoteLineId: '55555555-5555-4555-8555-555555555555',
  description: 'Hora de soporte',
  billingMode: 'CONSUMPTION',
  quantity: 0,
  invoicedQty: 10,
  pending: null,
  unitPrice: 45,
};

describe('pendingLineToInvoiceLine', () => {
  it('fixed line uses pending quantity', () => {
    const line = pendingLineToInvoiceLine(base, 'FACTURA_A');
    expect(line.quantity).toBe('4');
    expect(line.unitPrice).toBe('560');
    expect(line.quoteLineId).toBe(base.quoteLineId);
  });

  it('consumption line leaves quantity empty', () => {
    expect(pendingLineToInvoiceLine(hours, 'FACTURA_A').quantity).toBe('');
  });

  it('type B grosses up price', () => {
    expect(pendingLineToInvoiceLine(hours, 'FACTURA_B').unitPrice).toBe('54.45');
  });

  it('prorates discount amount by pending', () => {
    const line = pendingLineToInvoiceLine({ ...base, discountAmount: 120 }, 'FACTURA_A');
    expect(line.discountAmount).toBe('40');
  });

  it('last batch takes the exact rest of the discount', () => {
    // 1 de descuento en 8 unidades: la primera factura llevó 0,13; las 7 restantes llevan 0,87
    const line = pendingLineToInvoiceLine(
      { ...base, quantity: 8, invoicedQty: 1, pending: 7, discountAmount: 1 },
      'FACTURA_A',
    );
    expect(line.discountAmount).toBe('0.87');
  });
  it('keeps percentage discount', () => {
    const line = pendingLineToInvoiceLine({ ...hours, discountPercent: 10 }, 'FACTURA_A');
    expect(line.discountPercent).toBe('10');
    expect(line.discountAmount).toBe('');
  });
});

describe('pendingLineBlocker', () => {
  const empty = { currency: 'ARS' as const, hasLines: false, quoteLineIds: [] };

  it('blocks EUR quote', () => {
    expect(pendingLineBlocker({ ...base, currency: 'EUR' }, empty)).toBe('Moneda no admitida');
  });

  it('blocks line already in invoice', () => {
    expect(
      pendingLineBlocker(base, { currency: 'USD', hasLines: true, quoteLineIds: [base.quoteLineId] }),
    ).toBe('Ya está en la factura');
  });

  it('blocks currency mismatch when invoice has lines', () => {
    expect(pendingLineBlocker(base, { currency: 'ARS', hasLines: true, quoteLineIds: [] })).toBe(
      'La factura está en Pesos',
    );
  });

  it('allows any currency on empty invoice', () => {
    expect(pendingLineBlocker(base, empty)).toBeNull();
  });
});
