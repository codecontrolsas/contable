import { describe, expect, it } from 'vitest';
import { isMovementChoiceComplete, toMovementChoices } from './movement-choice';
import type { PaymentMovementOptions } from '../bank-movement-usage/types';

const opt = (paymentId: string): PaymentMovementOptions => ({ paymentId, amount: 100, bankLabel: 'Banco', candidates: [] });

describe('movement-choice', () => {
  it('incompleto hasta elegir en cada pago', () => {
    const options = [opt('a'), opt('b')];
    expect(isMovementChoiceComplete(options, {})).toBe(false);
    expect(isMovementChoiceComplete(options, { a: 'm1' })).toBe(false);
    expect(isMovementChoiceComplete(options, { a: 'm1', b: 'NEW' })).toBe(true);
  });

  it("'NEW' no se manda al servidor", () => {
    expect(toMovementChoices({ a: 'm1', b: 'NEW' })).toEqual({ a: 'm1' });
  });
});
