import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { UserFacingError } from '@/shared/utils/action-result';

vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
const reverse = vi.fn();
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  reverseJournalEntryForDocument: (...args: unknown[]) => reverse(...args),
}));

const { claimMovementForDocument, findMatchingFreeMovements } = await import('./usage.server');

const MOVEMENT_DATE = new Date('2026-03-10T00:00:00Z');

function movementRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mov',
    bankAccountId: 'cta',
    type: 'WITHDRAWAL',
    amount: new Prisma.Decimal('1000'),
    date: MOVEMENT_DATE,
    description: 'Pago',
    paymentOrderId: null,
    receiptId: null,
    internalTransfer: false,
    bankAccount: { currency: 'ARS' },
    check: null,
    journalEntry: null,
    paymentOrderPayment: null,
    receiptPayment: null,
    ...overrides,
  };
}

function buildTx(row: unknown, opts: { count?: number; lockedUntilDate?: Date | null } = {}) {
  return {
    bankMovement: {
      findFirst: vi.fn(async () => row),
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(async () => ({ count: opts.count ?? 1 })),
    },
    bankAccount: { update: vi.fn() },
    accountingSettings: { findUnique: vi.fn(async () => ({ lockedUntilDate: opts.lockedUntilDate ?? null })) },
    paymentOrderPayment: { update: vi.fn(async () => ({})) },
    receiptPayment: { update: vi.fn(async () => ({})) },
  };
}

const args = {
  companyId: 'c',
  userId: 'u',
  movementId: 'mov',
  paymentId: 'pay',
  document: { kind: 'PAYMENT_ORDER' as const, id: 'op', fullNumber: 'OP-0001' },
  expected: { bankAccountId: 'cta', amount: new Prisma.Decimal('1000') },
};

type Tx = Parameters<typeof claimMovementForDocument>[0];
const asTx = (tx: unknown) => tx as Tx;

describe('claimMovementForDocument', () => {
  beforeEach(() => reverse.mockReset());

  it('toma el movimiento sin cambiar el saldo', async () => {
    const tx = buildTx(movementRow());
    await claimMovementForDocument(asTx(tx), args);
    expect(tx.bankAccount.update).not.toHaveBeenCalled();
    expect(tx.bankMovement.updateMany).toHaveBeenCalledWith({
      where: { id: 'mov', companyId: 'c', paymentOrderId: null, receiptId: null },
      data: expect.objectContaining({
        paymentOrderId: 'op',
        journalEntryId: null,
        pendingDocument: null,
        reconciled: true,
        reconciledBy: 'u',
      }),
    });
    expect(tx.paymentOrderPayment.update).toHaveBeenCalledWith({
      where: { id: 'pay' },
      data: { bankMovementId: 'mov' },
    });
    expect(reverse).not.toHaveBeenCalled();
  });

  it('un recibo toma el movimiento con receiptId', async () => {
    const tx = buildTx(movementRow({ type: 'DEPOSIT' }));
    await claimMovementForDocument(asTx(tx), {
      ...args,
      document: { kind: 'RECEIPT', id: 'rec', fullNumber: 'R-0001' },
    });
    expect(tx.bankMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ receiptId: 'rec' }) })
    );
    expect(tx.receiptPayment.update).toHaveBeenCalled();
  });

  it('asiento contabilizado se revierte con la fecha del movimiento', async () => {
    const tx = buildTx(movementRow({ journalEntry: { id: 'e1', number: 123, status: 'POSTED' } }));
    await claimMovementForDocument(asTx(tx), args);
    expect(reverse).toHaveBeenCalledWith(
      expect.objectContaining({ entryId: 'e1', companyId: 'c', userId: 'u', date: MOVEMENT_DATE }),
      tx
    );
    expect(tx.bankMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ journalEntryId: null }) })
    );
  });

  it('asiento en borrador se elimina', async () => {
    const tx = buildTx(movementRow({ journalEntry: { id: 'e1', number: 5, status: 'DRAFT' } }));
    await claimMovementForDocument(asTx(tx), args);
    expect(reverse).toHaveBeenCalledTimes(1);
    expect(tx.bankMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ journalEntryId: null }) })
    );
  });

  it('asiento ya revertido no se vuelve a revertir', async () => {
    const tx = buildTx(movementRow({ journalEntry: { id: 'e1', number: 5, status: 'REVERSED' } }));
    await claimMovementForDocument(asTx(tx), args);
    expect(reverse).not.toHaveBeenCalled();
    expect(tx.bankMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ journalEntryId: null }) })
    );
  });

  it('período cerrado no confirma y no toca nada', async () => {
    const tx = buildTx(movementRow({ journalEntry: { id: 'e1', number: 123, status: 'POSTED' } }), {
      lockedUntilDate: MOVEMENT_DATE,
    });
    await expect(claimMovementForDocument(asTx(tx), args)).rejects.toThrow(
      'El asiento N° 123 del movimiento es de un período cerrado; no se puede revertir'
    );
    expect(tx.bankMovement.updateMany).not.toHaveBeenCalled();
    expect(reverse).not.toHaveBeenCalled();
  });

  it('período cerrado se compara por día: movimiento del último día bloqueado con hora', async () => {
    const tx = buildTx(
      movementRow({ date: new Date('2026-03-10T15:00:00'), journalEntry: { id: 'e1', number: 123, status: 'POSTED' } }),
      { lockedUntilDate: new Date('2026-03-10T00:00:00') }
    );
    await expect(claimMovementForDocument(asTx(tx), args)).rejects.toThrow(
      'El asiento N° 123 del movimiento es de un período cerrado; no se puede revertir'
    );
    expect(tx.bankMovement.updateMany).not.toHaveBeenCalled();
    expect(reverse).not.toHaveBeenCalled();
  });

  const changed = 'El movimiento bancario cambió mientras se preparaba el documento: recargá la página';

  it('importe distinto: mensaje de recargar', async () => {
    const tx = buildTx(movementRow({ amount: new Prisma.Decimal('999') }));
    await expect(claimMovementForDocument(asTx(tx), args)).rejects.toThrow(changed);
    expect(tx.bankMovement.updateMany).not.toHaveBeenCalled();
  });

  it('movimiento tomado por otro documento: mensaje de recargar', async () => {
    const tx = buildTx(movementRow({ paymentOrderId: 'otra-op' }));
    await expect(claimMovementForDocument(asTx(tx), args)).rejects.toThrow(changed);
  });

  it('los mensajes llegan al usuario (UserFacingError)', async () => {
    const changedTx = buildTx(movementRow({ amount: new Prisma.Decimal('999') }));
    await expect(claimMovementForDocument(asTx(changedTx), args)).rejects.toBeInstanceOf(UserFacingError);
    const lockedTx = buildTx(movementRow({ journalEntry: { id: 'e1', number: 123, status: 'POSTED' } }), {
      lockedUntilDate: MOVEMENT_DATE,
    });
    await expect(claimMovementForDocument(asTx(lockedTx), args)).rejects.toBeInstanceOf(UserFacingError);
    const raceTx = buildTx(movementRow(), { count: 0 });
    await expect(claimMovementForDocument(asTx(raceTx), args)).rejects.toBeInstanceOf(UserFacingError);
  });

  it('una transferencia entre cuentas propias no se toma', async () => {
    const tx = buildTx(movementRow({ type: 'TRANSFER_OUT', internalTransfer: true }));
    await expect(claimMovementForDocument(asTx(tx), args)).rejects.toThrow(changed);
    expect(tx.bankMovement.updateMany).not.toHaveBeenCalled();
  });

  it('la toma concurrente (count 0) también pide recargar', async () => {
    const tx = buildTx(movementRow(), { count: 0 });
    await expect(claimMovementForDocument(asTx(tx), args)).rejects.toThrow(changed);
  });
});

describe('findMatchingFreeMovements', () => {
  it('respeta ±5 días y el sentido', async () => {
    const tx = buildTx(null);
    const amount = new Prisma.Decimal('1000');
    await findMatchingFreeMovements(asTx(tx), {
      companyId: 'c',
      bankAccountId: 'cta',
      amount,
      direction: 'OUTGOING',
      date: new Date('2026-03-10T12:00:00'),
    });
    const where = (tx.bankMovement.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where).toMatchObject({
      companyId: 'c',
      bankAccountId: 'cta',
      amount,
      type: { in: ['WITHDRAWAL', 'TRANSFER_OUT', 'DEBIT'] },
      paymentOrderId: null,
      receiptId: null,
      check: null,
      internalTransfer: false,
    });
    const range = where.date as { gte: Date; lte: Date };
    expect(range.gte.getTime()).toBeLessThanOrEqual(new Date('2026-03-05T12:00:00').getTime());
    expect(range.gte.getTime()).toBeGreaterThan(new Date('2026-03-04T00:00:00').getTime());
    expect(range.lte.getTime()).toBeGreaterThanOrEqual(new Date('2026-03-15T12:00:00').getTime());
  });

  it('el sentido entrante usa los tipos de ingreso', async () => {
    const tx = buildTx(null);
    await findMatchingFreeMovements(asTx(tx), {
      companyId: 'c', bankAccountId: 'cta', amount: new Prisma.Decimal('1'), direction: 'INCOMING', date: new Date(),
    });
    const where = (tx.bankMovement.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where.type).toEqual({ in: ['DEPOSIT', 'TRANSFER_IN'] });
  });
});
