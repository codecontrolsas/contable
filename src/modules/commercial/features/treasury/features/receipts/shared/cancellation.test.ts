import { describe, expect, it } from 'vitest';
import { getCheckCancellationBlocker, getGeneratedDocumentsBlocker, resolveInvoiceStatusByPaidAmount } from './cancellation';

describe('resolveInvoiceStatusByPaidAmount', () => {
  it('queda cobrada si lo pagado cubre el total', () => {
    expect(resolveInvoiceStatusByPaidAmount(1000, 1000)).toBe('PAID');
  });

  it('queda parcialmente cobrada si quedó un pago menor al total', () => {
    expect(resolveInvoiceStatusByPaidAmount(1000, 400)).toBe('PARTIAL_PAID');
  });

  it('vuelve a confirmada (pendiente) si no queda nada cobrado', () => {
    expect(resolveInvoiceStatusByPaidAmount(1000, 0)).toBe('CONFIRMED');
  });
});

describe('getCheckCancellationBlocker', () => {
  it('no bloquea si no hay cheques', () => {
    expect(getCheckCancellationBlocker([])).toBeNull();
  });

  it('no bloquea con cheques en cartera o ya anulados', () => {
    expect(
      getCheckCancellationBlocker([
        { checkNumber: '1', status: 'PORTFOLIO' },
        { checkNumber: '2', status: 'VOIDED' },
      ])
    ).toBeNull();
  });

  it('bloquea si un cheque ya fue depositado y lo nombra', () => {
    const message = getCheckCancellationBlocker([
      { checkNumber: '1', status: 'PORTFOLIO' },
      { checkNumber: '777', status: 'DEPOSITED' },
    ]);
    expect(message).toContain('N° 777 (depositado)');
    expect(message).not.toContain('N° 1 ');
  });

  it('bloquea con cheques endosados', () => {
    expect(getCheckCancellationBlocker([{ checkNumber: '9', status: 'ENDORSED' }])).toContain('endosado');
  });
});

describe('getGeneratedDocumentsBlocker', () => {
  it('sin comprobantes generados no bloquea', () => {
    expect(getGeneratedDocumentsBlocker([])).toBeNull();
  });

  it('una ND sin CAE no bloquea: se anula junto con el recibo', () => {
    expect(
      getGeneratedDocumentsBlocker([{ fullNumber: '0001-00000012', voucherType: 'NOTA_DEBITO_A', cae: null }]),
    ).toBeNull();
  });

  it('una ND con CAE bloquea con un mensaje claro', () => {
    expect(
      getGeneratedDocumentsBlocker([{ fullNumber: '0001-00000012', voucherType: 'NOTA_DEBITO_A', cae: '7412' }]),
    ).toBe(
      'No se puede anular: la Nota de Débito 0001-00000012 ya tiene CAE. Compensala primero con una Nota de Crédito.',
    );
  });

  it('una NC con CAE bloquea pidiendo compensarla con una ND', () => {
    expect(
      getGeneratedDocumentsBlocker([{ fullNumber: '0001-00000003', voucherType: 'NOTA_CREDITO_B', cae: '7412' }]),
    ).toBe(
      'No se puede anular: la Nota de Crédito 0001-00000003 ya tiene CAE. Compensala primero con una Nota de Débito.',
    );
  });
});

describe('resolveInvoiceStatusByPaidAmount - centavos', () => {
  it('queda cobrada aunque la suma en punto flotante quede apenas por debajo del total', () => {
    // 2558.39 + 927.18 = 3485.5699999... en punto flotante
    expect(resolveInvoiceStatusByPaidAmount(3485.57, 2558.39 + 927.18)).toBe('PAID');
  });
});
