import { describe, expect, it } from 'vitest';
import { buildMovementRowUsage, type MovementRowFacts } from './row-usage';

const free: MovementRowFacts = {
  id: 'm1',
  bankAccountId: 'ba1',
  amount: 1500.5,
  date: new Date('2026-12-10T12:00:00Z'),
  description: 'Transferencia Proveedor SA',
  currency: 'ARS',
  type: 'TRANSFER_OUT',
  paymentOrderId: null,
  receiptId: null,
  hasCheck: false,
  reservedBy: null,
  internalTransfer: false,
  ownEntryNumber: null,
  pendingDocument: null,
  suggestedPartyId: 'sup1',
};

describe('buildMovementRowUsage', () => {
  it('transferencia entre cuentas propias: sin generar documento ni asignar cuenta', () => {
    const u = buildMovementRowUsage({ ...free, internalTransfer: true });
    expect(u.canGeneratePaymentOrder).toBe(false);
    expect(u.canGenerateReceipt).toBe(false);
    expect(u.canAssignAccount).toBe(false);
  });

  it('egreso libre en pesos puede generar OP y no recibo', () => {
    const u = buildMovementRowUsage(free);
    expect(u.canGeneratePaymentOrder).toBe(true);
    expect(u.canGenerateReceipt).toBe(false);
    expect(u.canAssignAccount).toBe(true);
  });

  it('ingreso libre puede generar recibo', () => {
    const u = buildMovementRowUsage({ ...free, type: 'DEPOSIT' });
    expect(u.canGenerateReceipt).toBe(true);
    expect(u.canGeneratePaymentOrder).toBe(false);
  });

  it('reservado muestra el número y no permite generar', () => {
    const u = buildMovementRowUsage({
      ...free,
      reservedBy: { paymentId: 'p1', fullNumber: 'OP-0001-00000007' },
    });
    expect(u.reservedBy).toBe('OP-0001-00000007');
    expect(u.canGeneratePaymentOrder).toBe(false);
    expect(u.canGenerateReceipt).toBe(false);
    expect(u.canAssignAccount).toBe(false);
  });

  it('cuenta en dólares no permite nada', () => {
    const u = buildMovementRowUsage({ ...free, currency: 'USD' });
    expect(u.canGeneratePaymentOrder).toBe(false);
    expect(u.canGenerateReceipt).toBe(false);
    expect(u.canAssignAccount).toBe(false);
  });

  it('con asiento propio permite generar pero no asignar cuenta', () => {
    const u = buildMovementRowUsage({ ...free, ownEntryNumber: 42 });
    expect(u.canGeneratePaymentOrder).toBe(true);
    expect(u.canAssignAccount).toBe(false);
    expect(u.ownEntryNumber).toBe(42);
  });

  it('comisión libre sin asiento puede asignar cuenta', () => {
    const u = buildMovementRowUsage({ ...free, type: 'FEE' });
    expect(u.canGeneratePaymentOrder).toBe(false);
    expect(u.canGenerateReceipt).toBe(false);
    expect(u.canAssignAccount).toBe(true);
  });

  it('movimiento de cheque no puede asignar cuenta', () => {
    expect(buildMovementRowUsage({ ...free, hasCheck: true }).canAssignAccount).toBe(false);
    expect(buildMovementRowUsage({ ...free, type: 'CHECK' }).canAssignAccount).toBe(false);
  });

  it('prefill lleva importe, cuenta, fecha y asiento propio', () => {
    const u = buildMovementRowUsage({ ...free, ownEntryNumber: 42, pendingDocument: 'PAYMENT_ORDER' });
    expect(u.prefill).toEqual({
      movementId: 'm1',
      bankAccountId: 'ba1',
      amount: 1500.5,
      date: free.date,
      description: 'Transferencia Proveedor SA',
      suggestedPartyId: 'sup1',
      ownEntryNumber: 42,
    });
    expect(u.pendingDocument).toBe('PAYMENT_ORDER');
  });
});
