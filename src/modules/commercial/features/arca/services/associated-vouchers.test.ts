import { describe, expect, it } from 'vitest';
import { buildAssociatedVouchers } from './associated-vouchers';

const original = {
  voucherType: 'FACTURA_A',
  number: 12,
  issueDate: new Date(2026, 11, 1),
  pointOfSale: { number: 3 },
};

const expected = [{ tipo: 1, ptoVta: 3, nro: 12, cuit: '30711111111', cbteFch: '20261201' }];

describe('buildAssociatedVouchers', () => {
  it('Nota de Crédito con factura original: informa el comprobante asociado', () => {
    expect(buildAssociatedVouchers({ voucherType: 'NOTA_CREDITO_A', originalInvoice: original }, '30711111111')).toEqual(expected);
  });

  it('Nota de Débito con factura original: también informa el comprobante asociado', () => {
    expect(buildAssociatedVouchers({ voucherType: 'NOTA_DEBITO_A', originalInvoice: original }, '30711111111')).toEqual(expected);
  });

  it('una factura no lleva comprobantes asociados', () => {
    expect(buildAssociatedVouchers({ voucherType: 'FACTURA_A', originalInvoice: original }, '30711111111')).toBeUndefined();
  });

  it('una Nota de Débito sin factura original no lleva comprobantes asociados', () => {
    expect(buildAssociatedVouchers({ voucherType: 'NOTA_DEBITO_A', originalInvoice: null }, '30711111111')).toBeUndefined();
  });
});
