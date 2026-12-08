import { describe, expect, it } from 'vitest';
import { computeInvoiceAmounts } from './invoice-calculations';

const line = (unitPrice: number, vatRate = 21) => ({
  quantity: 1,
  unitPrice,
  vatRate,
  discountPercent: null,
  discountAmount: null,
});

const base = { globalDiscountPercent: null, globalDiscountAmount: null, currency: 'ARS' as const, exchangeRate: null };

describe('computeInvoiceAmounts', () => {
  it('Factura A: precio neto + IVA', () => {
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: [line(1000)] });
    expect(result.lines[0]).toMatchObject({ unitPrice: 1000, subtotal: 1000, vatAmount: 210, total: 1210 });
    expect(result).toMatchObject({ subtotal: 1000, vatAmount: 210, total: 1210, foreignTotal: null, exchangeRate: null });
  });

  it('Factura B: el precio ya incluye IVA', () => {
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_B', lines: [line(1210)] });
    expect(result.lines[0]).toMatchObject({ subtotal: 1000, vatAmount: 210, total: 1210 });
    expect(result).toMatchObject({ subtotal: 1000, vatAmount: 210, total: 1210 });
  });

  it('descuento global del 10% en A y en B', () => {
    expect(
      computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', globalDiscountPercent: 10, lines: [line(1000)] }),
    ).toMatchObject({ subtotal: 900, vatAmount: 189, total: 1089, discountTotal: 100, totalBeforeDiscount: 1000 });
    expect(
      computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_B', globalDiscountPercent: 10, lines: [line(1210)] }),
    ).toMatchObject({ subtotal: 900, vatAmount: 189, total: 1089, discountTotal: 121, totalBeforeDiscount: 1210 });
  });

  it('factura en dólares: convierte los precios a pesos y guarda el total en USD', () => {
    const result = computeInvoiceAmounts({
      ...base,
      voucherType: 'FACTURA_A',
      currency: 'USD',
      exchangeRate: 1000,
      lines: [line(225)],
    });
    expect(result.lines[0]).toMatchObject({ unitPrice: 225000, subtotal: 225000, vatAmount: 47250, total: 272250 });
    expect(result).toMatchObject({ total: 272250, currency: 'USD', exchangeRate: 1000, foreignTotal: 272.25 });
  });

  it('factura en dólares: el descuento global en importe también se convierte', () => {
    const result = computeInvoiceAmounts({
      ...base,
      voucherType: 'FACTURA_A',
      currency: 'USD',
      exchangeRate: 1000,
      globalDiscountAmount: 25,
      lines: [line(225)],
    });
    expect(result).toMatchObject({ subtotal: 200000, total: 242000, globalDiscountAmount: 25000 });
  });
});
