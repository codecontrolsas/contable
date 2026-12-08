import { describe, expect, it } from 'vitest';
import { getCheckCancellationBlocker, resolveInvoiceStatusByPaidAmount } from './cancellation';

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
