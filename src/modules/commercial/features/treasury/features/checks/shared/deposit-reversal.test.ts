import { describe, expect, it } from 'vitest';
import { revertCheckDeposit } from './deposit-reversal';

function makeDb() {
  const movements = new Map([['m1', { id: 'm1', bankAccountId: 'b1', amount: 300 }]]);
  const accounts = new Map([['b1', { balance: 1000 }]]);
  const tx = {
    bankMovement: {
      delete: async ({ where }: { where: { id: string } }) => {
        const movement = movements.get(where.id)!;
        movements.delete(where.id);
        return movement;
      },
    },
    bankAccount: {
      update: async ({ where, data }: { where: { id: string }; data: { balance: { decrement: number } } }) => {
        accounts.get(where.id)!.balance -= data.balance.decrement;
      },
    },
  };
  return { tx: tx as never, movements, balance: () => accounts.get('b1')!.balance };
}

describe('revertCheckDeposit', () => {
  it('borra el depósito y descuenta su importe del saldo del banco', async () => {
    const db = makeDb();
    await revertCheckDeposit(db.tx, 'm1');
    expect(db.movements.size).toBe(0);
    expect(db.balance()).toBe(700);
  });

  it('sin depósito asociado no toca el saldo', async () => {
    const db = makeDb();
    await revertCheckDeposit(db.tx, null);
    expect(db.movements.size).toBe(1);
    expect(db.balance()).toBe(1000);
  });
});
