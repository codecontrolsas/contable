import { describe, expect, it } from 'vitest';
import { createReceiptSchema, paymentOrderPaymentSchema, receiptPaymentSchema } from './validators';

// Helpers para armar pagos válidos según el método, sin repetir campos en cada test
const basePayment = { amount: '1000.00' };

const cardFields = { cardId: '11111111-1111-4111-8111-111111111111' };

const checkFields = {
  checkNumber: '00012345',
  checkBankName: 'Santander',
  checkDueDate: new Date('2026-09-30'),
  checkDrawerName: 'Cliente SA',
};

const BANK_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const CASH_REGISTER_ID = '33333333-3333-4333-8333-333333333333';

// Devuelve los paths de los campos que fallaron, para asertar el error exacto
function errorPaths(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  if (result.success || !result.error) return [];
  return result.error.issues.map((issue) => issue.path.join('.'));
}

describe('receiptPaymentSchema - destino de fondos', () => {
  it('rechaza TRANSFER sin cuenta bancaria', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'TRANSFER',
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('bankAccountId');
  });

  it('acepta TRANSFER con cuenta bancaria', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'TRANSFER',
      bankAccountId: BANK_ACCOUNT_ID,
    });

    expect(result.success).toBe(true);
  });

  it('rechaza DEBIT_CARD sin cuenta bancaria (el cobro acredita en el banco)', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      ...cardFields,
      paymentMethod: 'DEBIT_CARD',
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('bankAccountId');
  });

  it('rechaza CASH sin caja', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'CASH',
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('cashRegisterId');
  });

  it('acepta CASH con caja', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'CASH',
      cashRegisterId: CASH_REGISTER_ID,
    });

    expect(result.success).toBe(true);
  });

  it('acepta CHECK sin cuenta bancaria (el cheque va a cartera)', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      ...checkFields,
      paymentMethod: 'CHECK',
    });

    expect(result.success).toBe(true);
  });

  it('acepta CREDIT_CARD sin cuenta bancaria (acredita en la liquidación)', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      ...cardFields,
      paymentMethod: 'CREDIT_CARD',
      installmentsCount: 3,
    });

    expect(result.success).toBe(true);
  });

  it('acepta ACCOUNT sin destino de fondos (no mueve dinero)', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'ACCOUNT',
    });

    expect(result.success).toBe(true);
  });

  it('sigue exigiendo cuenta de depósito para ECHEQ', () => {
    const result = receiptPaymentSchema.safeParse({
      ...basePayment,
      ...checkFields,
      paymentMethod: 'ECHEQ',
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('bankAccountId');
  });
});

describe('paymentOrderPaymentSchema - destino de fondos', () => {
  it('rechaza TRANSFER sin cuenta bancaria', () => {
    const result = paymentOrderPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'TRANSFER',
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('bankAccountId');
  });

  it('rechaza CASH sin caja', () => {
    const result = paymentOrderPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'CASH',
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('cashRegisterId');
  });

  it('acepta DEBIT_CARD sin cuenta bancaria (puede ser tarjeta de un socio)', () => {
    const result = paymentOrderPaymentSchema.safeParse({
      ...basePayment,
      ...cardFields,
      paymentMethod: 'DEBIT_CARD',
    });

    expect(result.success).toBe(true);
  });

  it('acepta CHECK de tercero endosado sin cuenta bancaria', () => {
    const result = paymentOrderPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'CHECK',
      checkOwnership: 'THIRD_PARTY',
      endorsedCheckId: '44444444-4444-4444-8444-444444444444',
    });

    expect(result.success).toBe(true);
  });
});

describe('createReceiptSchema - total con diferencia de cambio', () => {
  const base = {
    customerId: '11111111-1111-4111-8111-111111111111',
    date: new Date(2026, 11, 8),
    withholdings: [],
  };
  const pesos = { invoiceId: '22222222-2222-4222-8222-222222222222', amount: '1000' };
  const usd = {
    invoiceId: '33333333-3333-4333-8333-333333333333',
    amount: '272250',
    foreignAmount: '272.25',
    paymentRate: '1050',
    exchangeDifference: '13612.5',
  };
  const cash = (amount: string) => ({ paymentMethod: 'ACCOUNT' as const, amount });

  it('una factura en pesos y otra en USD: los pagos cubren lo imputado más la diferencia', () => {
    expect(createReceiptSchema.safeParse({ ...base, items: [pesos, usd], payments: [cash('286862.5')] }).success).toBe(true);
  });

  it('rechaza pagos que no cubren la diferencia de cambio', () => {
    expect(createReceiptSchema.safeParse({ ...base, items: [pesos, usd], payments: [cash('273250')] }).success).toBe(false);
  });

  it('solo pesos: sigue exigiendo pagos iguales a lo imputado', () => {
    expect(createReceiptSchema.safeParse({ ...base, items: [pesos], payments: [cash('1000')] }).success).toBe(true);
    expect(createReceiptSchema.safeParse({ ...base, items: [pesos], payments: [cash('999')] }).success).toBe(false);
  });
});

describe('pago con movimiento bancario existente', () => {
  const MOVEMENT_ID = '55555555-5555-4555-8555-555555555555';

  it.each([
    ['receiptPaymentSchema', receiptPaymentSchema],
    ['paymentOrderPaymentSchema', paymentOrderPaymentSchema],
  ] as const)('pago con movimiento exige transferencia (%s)', (_name, schema) => {
    const result = schema.safeParse({
      ...basePayment,
      paymentMethod: 'DEBIT_CARD',
      ...cardFields,
      bankAccountId: BANK_ACCOUNT_ID,
      bankMovementId: MOVEMENT_ID,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.message)).toContain(
        'Un pago con movimiento bancario tiene que ser una transferencia'
      );
    }
  });

  it.each([
    ['receiptPaymentSchema', receiptPaymentSchema],
    ['paymentOrderPaymentSchema', paymentOrderPaymentSchema],
  ] as const)('pago con movimiento exige cuenta (%s)', (_name, schema) => {
    const result = schema.safeParse({
      ...basePayment,
      paymentMethod: 'TRANSFER',
      bankMovementId: MOVEMENT_ID,
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('bankAccountId');
  });

  it('transferencia con cuenta y movimiento es válida', () => {
    const result = paymentOrderPaymentSchema.safeParse({
      ...basePayment,
      paymentMethod: 'TRANSFER',
      bankAccountId: BANK_ACCOUNT_ID,
      bankMovementId: MOVEMENT_ID,
    });

    expect(result.success).toBe(true);
  });
});
