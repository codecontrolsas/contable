import { describe, expect, it } from 'vitest';
import {
  checkSalePrintedTotal,
  ISSUED_VOUCHER_TYPES,
  issuedFormValues,
  issuedInvoiceInput,
  lineValuesFromProduct,
} from './issued-invoice';
import type { SaleReadingResult } from './sale-from-reading';
import type { InvoiceFormInput } from './validators';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const POS = '22222222-2222-4222-8222-222222222222';
const PRODUCT = '33333333-3333-4333-8333-333333333333';

const line = { productId: PRODUCT, description: 'Servicio', quantity: '1', unitPrice: '100', vatRate: '21' };

const formData = (over: Partial<InvoiceFormInput> = {}): InvoiceFormInput => ({
  customerId: CUSTOMER,
  pointOfSaleId: POS,
  voucherType: 'FACTURA_A',
  issueDate: new Date('2026-12-01T12:00:00Z'),
  currency: 'ARS',
  exchangeRate: '',
  notes: '',
  internalNotes: '',
  lines: [line],
  issuedNumber: '00012977',
  cae: '70123456789012',
  caeExpiryDate: new Date('2026-12-11T12:00:00Z'),
  printedTotal: '121',
  ...over,
});

const base = {
  customerId: '',
  pointOfSaleId: '',
  voucherType: 'FACTURA_B' as const,
  currency: 'ARS' as const,
  exchangeRate: '',
  issueDate: new Date('2026-12-21T12:00:00Z'),
  notes: '',
  lines: [],
};

const issued = { number: '12977', cae: '70123456789012', caeExpiryDate: new Date('2026-12-11T12:00:00Z') };

describe('ISSUED_VOUCHER_TYPES', () => {
  it('lista facturas, NC y ND, sin recibo', () => {
    const values = ISSUED_VOUCHER_TYPES.map(([value]) => value);
    expect(values).toHaveLength(9);
    expect(values).not.toContain('RECIBO');
  });
});

describe('issuedFormValues', () => {
  it('pone lo leído sobre los valores de la carga manual', () => {
    const reading: Pick<SaleReadingResult, 'values' | 'printedTotal'> = {
      values: {
        customerId: CUSTOMER,
        voucherType: 'FACTURA_A',
        issueDate: undefined,
        currency: 'ARS',
        exchangeRate: undefined,
        globalDiscountAmount: undefined,
        lines: [line],
      },
      printedTotal: 121.5,
    };
    expect(issuedFormValues(base, issued, reading)).toMatchObject({
      customerId: CUSTOMER,
      voucherType: 'FACTURA_A',
      exchangeRate: '',
      lines: [line],
      issuedNumber: '12977',
      cae: '70123456789012',
      caeExpiryDate: issued.caeExpiryDate,
      printedTotal: '121.5',
    });
  });

  it('una fecha que no se leyó queda vacía, no se reemplaza por hoy', () => {
    const values = issuedFormValues(base, issued, { values: { issueDate: undefined }, printedTotal: null });
    expect(values.issueDate).toBeUndefined();
    expect(values.printedTotal).toBe('');
  });

  it('sin lectura conserva los valores de la carga manual', () => {
    const empty = { number: '', cae: '', caeExpiryDate: undefined };
    expect(issuedFormValues(base, empty)).toEqual({
      ...base,
      globalDiscountAmount: undefined,
      issuedNumber: '',
      cae: '',
      caeExpiryDate: undefined,
      printedTotal: '',
    });
  });
});

describe('issuedInvoiceInput', () => {
  it('separa número, CAE y total impreso de la factura', () => {
    const input = issuedInvoiceInput(formData());
    expect(input).toMatchObject({
      customerId: CUSTOMER,
      number: '00012977',
      cae: '70123456789012',
      caeExpiryDate: new Date('2026-12-11T12:00:00Z'),
      printedTotal: 121,
    });
    expect(input).not.toHaveProperty('issuedNumber');
  });

  it('sin CAE manda CAE y vencimiento en null', () => {
    const input = issuedInvoiceInput(formData({ cae: '', caeExpiryDate: new Date() }));
    expect(input.cae).toBeNull();
    expect(input.caeExpiryDate).toBeNull();
  });

  it('un total impreso vacío o inválido va en null', () => {
    expect(issuedInvoiceInput(formData({ printedTotal: '' })).printedTotal).toBeNull();
    expect(issuedInvoiceInput(formData({ printedTotal: 'abc' })).printedTotal).toBeNull();
    expect(issuedInvoiceInput(formData({ printedTotal: undefined })).printedTotal).toBeNull();
  });
});

describe('checkSalePrintedTotal', () => {
  it('sin total impreso no compara', () => {
    expect(checkSalePrintedTotal({ printedTotal: '', lines: [line] })).toBeNull();
  });

  it('hasta $1 de diferencia coincide', () => {
    expect(checkSalePrintedTotal(formData({ printedTotal: '121.40' }))).toEqual({
      calculated: 121,
      printed: 121.4,
      difference: 0.4,
      matches: true,
    });
  });

  it('más de $1 no coincide', () => {
    expect(checkSalePrintedTotal(formData({ printedTotal: '126' }))).toMatchObject({
      difference: 5,
      matches: false,
    });
  });

  it('factura B: el precio ya incluye IVA', () => {
    expect(checkSalePrintedTotal(formData({ voucherType: 'FACTURA_B', printedTotal: '100' }))).toMatchObject({
      calculated: 100,
      matches: true,
    });
  });

  it('en dólares compara en la moneda de la factura, sin convertir', () => {
    const check = checkSalePrintedTotal(formData({ currency: 'USD', exchangeRate: '1000', printedTotal: '121' }));
    expect(check).toMatchObject({ calculated: 121, matches: true });
  });

  it('descuento global y líneas a medio cargar', () => {
    const check = checkSalePrintedTotal({
      voucherType: 'FACTURA_A',
      globalDiscountAmount: '10',
      printedTotal: '108.9',
      lines: [line, { quantity: '', unitPrice: undefined }],
    });
    expect(check).toMatchObject({ calculated: 108.9, matches: true });
  });
});

describe('lineValuesFromProduct', () => {
  const product = { name: 'Disco de corte', salePrice: 1000, vatRate: 21 };
  const ctx = { isFromReading: false, currency: 'ARS', exchangeRate: null, isTypeC: false };
  const empty = { description: '', unitPrice: '', vatRate: '' };

  it('línea nueva: toma todo del catálogo', () => {
    expect(lineValuesFromProduct(empty, product, ctx)).toEqual({
      description: 'Disco de corte',
      unitPrice: '1000',
      vatRate: '21',
    });
  });

  it('factura en dólares: convierte el precio del catálogo al tipo de cambio', () => {
    expect(lineValuesFromProduct(empty, product, { ...ctx, currency: 'USD', exchangeRate: 800 }).unitPrice).toBe('1.25');
  });

  it('un precio leído no se convierte ni se reemplaza', () => {
    const read = { description: 'Disco', unitPrice: '3.5', vatRate: '21' };
    expect(
      lineValuesFromProduct(read, product, { ...ctx, isFromReading: true, currency: 'USD', exchangeRate: 800 })
    ).toEqual({});
  });

  it('factura C: el IVA del catálogo queda en 0', () => {
    expect(lineValuesFromProduct(empty, product, { ...ctx, isTypeC: true }).vatRate).toBe('0');
  });
});
