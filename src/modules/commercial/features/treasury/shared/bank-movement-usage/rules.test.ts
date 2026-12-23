import { describe, expect, it } from 'vitest';
import {
  assignAccountBlocker,
  directionOf,
  movementBlocker,
  splitReceiptMovements,
  type MovementUsageFacts,
} from './rules';

const free: MovementUsageFacts = {
  currency: 'ARS',
  type: 'WITHDRAWAL',
  paymentOrderId: null,
  receiptId: null,
  hasCheck: false,
  reservedBy: null,
  internalTransfer: false,
};

const INTERNAL = 'Es una transferencia entre cuentas propias';

describe('movementBlocker', () => {
  it('cuenta en moneda extranjera', () => {
    expect(movementBlocker({ ...free, currency: 'USD' }, 'OUTGOING')).toBe(
      'Solo se pueden usar movimientos de cuentas en pesos'
    );
  });
  it('vinculado a una orden de pago', () => {
    expect(movementBlocker({ ...free, paymentOrderId: 'op' }, 'OUTGOING')).toBe(
      'El movimiento ya está vinculado a un documento'
    );
  });
  it('vinculado a un recibo', () => {
    expect(movementBlocker({ ...free, type: 'DEPOSIT', receiptId: 'r' }, 'INCOMING')).toBe(
      'El movimiento ya está vinculado a un documento'
    );
  });
  it('de un cheque', () => {
    expect(movementBlocker({ ...free, hasCheck: true }, 'OUTGOING')).toBe(
      'El movimiento es de un cheque: se gestiona desde Cheques'
    );
  });
  it('tipo que no es egreso', () => {
    expect(movementBlocker({ ...free, type: 'DEPOSIT' }, 'OUTGOING')).toBe(
      'Solo los egresos (extracción, transferencia enviada o débito) pueden generar una orden de pago'
    );
  });
  it('tipo que no es ingreso', () => {
    expect(movementBlocker({ ...free, type: 'WITHDRAWAL' }, 'INCOMING')).toBe(
      'Solo los ingresos (depósito o transferencia recibida) pueden generar un recibo'
    );
  });
  it('reservado por un borrador ajeno', () => {
    expect(
      movementBlocker({ ...free, reservedBy: { paymentId: 'p1', fullNumber: 'OP-0001' } }, 'OUTGOING', ['p2'])
    ).toBe('El movimiento está reservado por OP-0001 (borrador)');
  });
  it('reservado por un pago propio no bloquea', () => {
    expect(
      movementBlocker({ ...free, reservedBy: { paymentId: 'p1', fullNumber: 'OP-0001' } }, 'OUTGOING', ['p1'])
    ).toBeNull();
  });
  it('libre devuelve null', () => {
    expect(movementBlocker(free, 'OUTGOING')).toBeNull();
    expect(movementBlocker({ ...free, type: 'TRANSFER_IN' }, 'INCOMING')).toBeNull();
  });
  it('transferencia entre cuentas propias: no genera OP ni recibo', () => {
    expect(movementBlocker({ ...free, type: 'TRANSFER_OUT', internalTransfer: true }, 'OUTGOING')).toBe(INTERNAL);
    expect(movementBlocker({ ...free, type: 'TRANSFER_IN', internalTransfer: true }, 'INCOMING')).toBe(INTERNAL);
  });
  it('transferencia entre cuentas propias: no se le asigna cuenta', () => {
    expect(assignAccountBlocker({ ...free, type: 'TRANSFER_OUT', internalTransfer: true }, false)).toBe(INTERNAL);
    expect(assignAccountBlocker({ ...free, type: 'TRANSFER_OUT' }, false)).toBeNull();
  });
  it('directionOf', () => {
    expect(directionOf('PAYMENT_ORDER')).toBe('OUTGOING');
    expect(directionOf('RECEIPT')).toBe('INCOMING');
  });
});

describe('splitReceiptMovements', () => {
  const transfer = { paymentMethod: 'TRANSFER', bankAccountId: 'cta', amount: 500, bankMovementId: null };

  it('el depósito creado por el recibo se contramueve', () => {
    expect(
      splitReceiptMovements([transfer], [{ id: 'm1', bankAccountId: 'cta', amount: 500, type: 'DEPOSIT' }])
    ).toEqual({ created: ['m1'], reused: [] });
  });
  it('el movimiento tomado por un pago se libera', () => {
    expect(
      splitReceiptMovements(
        [{ ...transfer, bankMovementId: 'm1' }],
        [{ id: 'm1', bankAccountId: 'cta', amount: 500, type: 'DEPOSIT' }]
      )
    ).toEqual({ created: [], reused: ['m1'] });
  });
  it('el depósito vinculado a mano se libera', () => {
    expect(
      splitReceiptMovements([], [{ id: 'm1', bankAccountId: 'cta', amount: 500, type: 'DEPOSIT' }])
    ).toEqual({ created: [], reused: ['m1'] });
  });
  it('dos pagos iguales a la misma cuenta emparejan uno a uno', () => {
    expect(
      splitReceiptMovements(
        [transfer, transfer],
        [
          { id: 'm1', bankAccountId: 'cta', amount: 500, type: 'DEPOSIT' },
          { id: 'm2', bankAccountId: 'cta', amount: 500, type: 'DEPOSIT' },
          { id: 'm3', bankAccountId: 'cta', amount: 500, type: 'DEPOSIT' },
        ]
      )
    ).toEqual({ created: ['m1', 'm2'], reused: ['m3'] });
  });
});
