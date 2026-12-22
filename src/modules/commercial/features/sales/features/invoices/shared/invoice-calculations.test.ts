import { describe, expect, it } from 'vitest';
import { computeInvoiceAmounts } from './invoice-calculations';
import { PRINTED_TOTAL_TOLERANCE } from '@/modules/commercial/shared/document-reading/types';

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

describe('computeInvoiceAmounts con total impreso', () => {
  const threeLines = [line(33.33), line(33.33), line(33.33)];

  it('sin total impreso, Factura A de 3 líneas de 33,33 da 120,99', () => {
    expect(computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: threeLines }).total).toBe(120.99);
  });

  it('Factura A: la diferencia de centavos queda en el neto de la línea 1 y el IVA no cambia', () => {
    const plain = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: threeLines });
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: threeLines, printedTotal: 121 });
    expect(result.total).toBe(121);
    expect(result.subtotal).toBeCloseTo(plain.subtotal + 0.01, 2);
    expect(result.vatAmount).toBe(plain.vatAmount);
    expect(result.lines[0].subtotal).toBeCloseTo(plain.lines[0].subtotal + 0.01, 2);
    expect(result.lines[0].total).toBeCloseTo(plain.lines[0].total + 0.01, 2);
    expect(result.lines[0].vatAmount).toBe(plain.lines[0].vatAmount);
    expect(result.lines[1]).toEqual(plain.lines[1]);
    expect(result.lines[2]).toEqual(plain.lines[2]);
  });

  it('con diferencia mayor a la tolerancia, ignora el total impreso', () => {
    expect(PRINTED_TOTAL_TOLERANCE).toBe(1);
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: threeLines, printedTotal: 122.5 });
    expect(result.total).toBe(120.99);
  });

  it('una diferencia de exactamente $1 se ajusta; un centavo más, no', () => {
    const atLimit = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: threeLines, printedTotal: 121.99 });
    expect(atLimit.total).toBe(121.99);
    expect(atLimit.subtotal).toBeCloseTo(99.99 + 1, 2);
    const beyond = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: threeLines, printedTotal: 122 });
    expect(beyond.total).toBe(120.99);
  });

  it('Factura B: ajusta hasta 0,40 de diferencia', () => {
    const plain = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_B', lines: [line(1210)] });
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_B', lines: [line(1210)], printedTotal: plain.total + 0.4 });
    expect(result.total).toBe(plain.total + 0.4);
    expect(result.vatAmount).toBe(plain.vatAmount);
  });

  it('en USD no ajusta', () => {
    const args = { ...base, currency: 'USD' as const, exchangeRate: 1000, voucherType: 'FACTURA_A', lines: threeLines };
    expect(computeInvoiceAmounts({ ...args, printedTotal: 121000 })).toEqual(computeInvoiceAmounts(args));
  });

  it('ajusta la línea de mayor total (la primera si empatan)', () => {
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: [line(10), line(100)], printedTotal: 133.6 });
    expect(result.lines[1].total).toBe(121.5);
    expect(result.lines[0].total).toBe(12.1);
  });

  it('si empatan, ajusta la primera línea', () => {
    const result = computeInvoiceAmounts({ ...base, voucherType: 'FACTURA_A', lines: [line(100), line(100)], printedTotal: 242.3 });
    expect(result.lines[0].total).toBe(121.3);
    expect(result.lines[1].total).toBe(121);
    expect(result.total).toBe(242.3);
  });
});
