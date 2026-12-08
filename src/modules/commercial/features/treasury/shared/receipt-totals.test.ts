import { describe, expect, it } from 'vitest';
import { receiptTotal, resolveReceiptItem } from './receipt-totals';

describe('receiptTotal', () => {
  it('suma lo imputado más las diferencias de cambio a favor de la empresa', () => {
    expect(
      receiptTotal([
        { amount: '1000' },
        { amount: '272250', exchangeDifference: '13612.5' },
      ]),
    ).toBe(286862.5);
  });

  it('una diferencia a favor del cliente no suma: ya está descontada de lo imputado', () => {
    expect(receiptTotal([{ amount: '258637.5', exchangeDifference: '-13612.5' }])).toBe(258637.5);
  });

  it('recibo solo en pesos: igual que antes', () => {
    expect(receiptTotal([{ amount: '100.10' }, { amount: '200.20' }])).toBe(300.3);
  });
});

const usdInvoice = {
  fullNumber: '0001-00000010',
  currency: 'USD',
  total: 272250,
  pendingAmount: 272250,
  exchangeRate: 1000,
  foreignTotal: 272.25,
};

describe('resolveReceiptItem', () => {
  it('factura en pesos: deja el importe como viene', () => {
    expect(
      resolveReceiptItem({ ...usdInvoice, currency: 'ARS', exchangeRate: null, foreignTotal: null }, { amount: '500' }),
    ).toEqual({ amount: 500, exchangeRate: null, foreignAmount: null, exchangeDifference: null });
  });

  it('factura en dólares: recalcula con el TC de cobro y no confía en el importe del navegador', () => {
    expect(
      resolveReceiptItem(usdInvoice, { amount: '1', foreignAmount: '272.25', paymentRate: '1050' }),
    ).toEqual({ amount: 272250, exchangeRate: 1050, foreignAmount: 272.25, exchangeDifference: 13612.5 });
  });

  it('rechaza cancelar más dólares que los pendientes', () => {
    expect(() => resolveReceiptItem(usdInvoice, { amount: '1', foreignAmount: '300', paymentRate: '1050' })).toThrow(
      'La factura 0001-00000010 tiene pendientes USD 272,25',
    );
  });

  it('rechaza un TC de cobro vacío o en cero', () => {
    expect(() => resolveReceiptItem(usdInvoice, { amount: '1', foreignAmount: '100', paymentRate: '0' })).toThrow(
      'Ingresá el tipo de cambio de cobro de la factura 0001-00000010',
    );
  });
});
