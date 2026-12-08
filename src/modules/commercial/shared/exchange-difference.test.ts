import { describe, expect, it } from 'vitest';
import {
  computeReceiptItemExchange,
  differenceVoucherType,
  exchangeDifferenceDescription,
  planExchangeDocuments,
  productPriceForInvoice,
  netToVatIncluded,
  pendingForeign,
  foreignReferenceLegend,
  generatedDocumentCancelBlocker,
  quoteLineToInvoicePrice,
  splitDifferenceByVat,
  toArs,
} from './exchange-difference';

// Ejemplo del diseño: cuota de implementación USD 225 + IVA = USD 272,25, factura al TC 1.000
const FULL = { foreignAmount: 272.25, pendingForeign: 272.25, pendingArs: 272250, issueRate: 1000 };

describe('toArs / netToVatIncluded', () => {
  it('convierte a pesos redondeando a centavos', () => {
    expect(toArs(225, 1000)).toBe(225000);
    expect(toArs(0.333, 3)).toBe(1);
  });

  it('pasa un precio neto a IVA incluido', () => {
    expect(netToVatIncluded(225, 21)).toBe(272.25);
  });
});

describe('computeReceiptItemExchange', () => {
  it('dólar más alto: imputa el valor de emisión y la diferencia va a una ND', () => {
    expect(computeReceiptItemExchange({ ...FULL, paymentRate: 1050 })).toEqual({
      amount: 272250,
      collected: 285862.5,
      difference: 13612.5,
    });
  });

  it('dólar más bajo: imputa lo cobrado y la diferencia va a una NC', () => {
    expect(computeReceiptItemExchange({ ...FULL, paymentRate: 950 })).toEqual({
      amount: 258637.5,
      collected: 258637.5,
      difference: -13612.5,
    });
  });

  it('mismo dólar: sin diferencia', () => {
    expect(computeReceiptItemExchange({ ...FULL, paymentRate: 1000 })).toEqual({
      amount: 272250,
      collected: 272250,
      difference: 0,
    });
  });

  it('pago parcial y luego el resto cierran exacto', () => {
    expect(
      computeReceiptItemExchange({ ...FULL, foreignAmount: 100, paymentRate: 1050 }),
    ).toEqual({ amount: 100000, collected: 105000, difference: 5000 });

    const rest = pendingForeign({ total: 272250, pendingArs: 172250, foreignTotal: 272.25, exchangeRate: 1000 });
    expect(rest).toBe(172.25);
    expect(
      computeReceiptItemExchange({
        foreignAmount: rest,
        pendingForeign: rest,
        pendingArs: 172250,
        issueRate: 1000,
        paymentRate: 1000,
      }).amount,
    ).toBe(172250);
  });

  it('con TC no redondo, cancelar todo el pendiente no deja centavos ni diferencia ficticia', () => {
    const rest = pendingForeign({ total: 100000, pendingArs: 33333.33, foreignTotal: 90.09, exchangeRate: 1109.99 });
    expect(rest).toBe(30.03);
    expect(
      computeReceiptItemExchange({
        foreignAmount: rest,
        pendingForeign: rest,
        pendingArs: 33333.33,
        issueRate: 1109.99,
        paymentRate: 1109.99,
      }),
    ).toEqual({ amount: 33333.33, collected: 33333.33, difference: 0 });
  });
});

describe('pendingForeign', () => {
  it('sin cobros usa el total en moneda extranjera guardado', () => {
    expect(pendingForeign({ total: 272250, pendingArs: 272250, foreignTotal: 272.25, exchangeRate: 1000 })).toBe(272.25);
  });
});

describe('differenceVoucherType', () => {
  it('elige ND o NC de la misma letra según el signo', () => {
    expect(differenceVoucherType('FACTURA_A', 1)).toBe('NOTA_DEBITO_A');
    expect(differenceVoucherType('FACTURA_B', -1)).toBe('NOTA_CREDITO_B');
    expect(differenceVoucherType('NOTA_DEBITO_C', 5)).toBe('NOTA_DEBITO_C');
    expect(differenceVoucherType('FACTURA_C', 0)).toBeNull();
  });
});

describe('splitDifferenceByVat', () => {
  it('una alícuota: neto + IVA del ejemplo', () => {
    expect(splitDifferenceByVat({ difference: 13612.5, lines: [{ subtotal: 225000, vatRate: 21 }], letter: 'A' })).toEqual([
      { vatRate: 21, net: 11250, vatAmount: 2362.5, total: 13612.5 },
    ]);
  });

  it('letra C: una sola línea sin IVA discriminado', () => {
    expect(splitDifferenceByVat({ difference: 13612.5, lines: [{ subtotal: 225000, vatRate: 0 }], letter: 'C' })).toEqual([
      { vatRate: 0, net: 13612.5, vatAmount: 0, total: 13612.5 },
    ]);
  });

  it('dos alícuotas: reparte proporcional y suma exacto la diferencia', () => {
    const parts = splitDifferenceByVat({
      difference: 100,
      lines: [
        { subtotal: 1000, vatRate: 21 },
        { subtotal: 1000, vatRate: 10.5 },
      ],
      letter: 'A',
    });
    expect(parts.map((p) => p.vatRate)).toEqual([21, 10.5]);
    expect(Math.round(parts.reduce((sum, p) => sum + p.total, 0) * 100) / 100).toBe(100);
    for (const p of parts) {
      expect(Math.round((p.net + p.vatAmount) * 100) / 100).toBe(p.total);
      expect(Math.abs(p.vatAmount - (p.net * p.vatRate) / 100)).toBeLessThanOrEqual(0.01);
    }
  });
});

describe('quoteLineToInvoicePrice', () => {
  it('en Factura B el precio neto del presupuesto pasa a IVA incluido', () => {
    expect(quoteLineToInvoicePrice(225, 21, 'FACTURA_B')).toBe(272.25);
  });

  it('en A y C se mantiene el neto', () => {
    expect(quoteLineToInvoicePrice(225, 21, 'FACTURA_A')).toBe(225);
    expect(quoteLineToInvoicePrice(225, 21, 'FACTURA_C')).toBe(225);
  });
});

describe('foreignReferenceLegend', () => {
  it('arma la leyenda de una factura en dólares', () => {
    expect(foreignReferenceLegend({ currency: 'USD', foreignTotal: 272.25, exchangeRate: 1050.5 })).toBe(
      'Equivalente a USD 272,25 — TC $ 1.050,50',
    );
  });

  it('no hay leyenda para facturas en pesos', () => {
    expect(foreignReferenceLegend({ currency: 'ARS', foreignTotal: null, exchangeRate: null })).toBeNull();
  });
});

describe('planExchangeDocuments', () => {
  it('ND para diferencias positivas, NC para negativas, nada si es cero', () => {
    expect(
      planExchangeDocuments([
        { invoiceId: 'a', exchangeDifference: 13612.5 },
        { invoiceId: 'b', exchangeDifference: 0 },
        { invoiceId: 'c', exchangeDifference: -5 },
        { invoiceId: 'd', exchangeDifference: null },
      ]),
    ).toEqual([
      { invoiceId: 'a', kind: 'ND', amount: 13612.5 },
      { invoiceId: 'c', kind: 'NC', amount: 5 },
    ]);
  });
});

describe('exchangeDifferenceDescription', () => {
  it('describe la factura, los dólares y los dos tipos de cambio', () => {
    expect(
      exchangeDifferenceDescription({
        invoiceNumber: '0001-00000010',
        currency: 'USD',
        foreignAmount: 272.25,
        issueRate: 1000,
        paymentRate: 1050,
      }),
    ).toBe('Diferencia de cambio s/ 0001-00000010 — USD 272,25 — TC $ 1.000,00 → $ 1.050,00');
  });
});

describe('productPriceForInvoice', () => {
  it('en pesos usa el precio de venta del producto', () => {
    expect(productPriceForInvoice(150000, 'ARS', null)).toBe('150000');
  });

  it('en dólares convierte el precio en pesos al TC de emisión', () => {
    expect(productPriceForInvoice(150000, 'USD', 1000)).toBe('150');
  });

  it('en dólares sin TC deja el precio vacío en vez de cargar pesos como dólares', () => {
    expect(productPriceForInvoice(150000, 'USD', null)).toBe('');
  });
});

describe('generatedDocumentCancelBlocker', () => {
  it('una ND/NC generada por un recibo solo se anula anulando el recibo', () => {
    expect(generatedDocumentCancelBlocker({ fullNumber: 'R-00012' })).toBe(
      'Este comprobante lo generó el recibo R-00012 por diferencia de cambio. Para anularlo, anulá el recibo.',
    );
  });

  it('un comprobante cargado a mano se puede anular', () => {
    expect(generatedDocumentCancelBlocker(null)).toBeNull();
  });
});
