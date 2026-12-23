import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { UserFacingError } from '@/shared/utils/action-result';

vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  reverseJournalEntryForDocument: vi.fn(),
}));

const { assertMovementReservable, rethrowMovementTaken, assertChoicesBelongToDocument } = await import(
  './reserve.server'
);

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mov',
    bankAccountId: 'cta',
    type: 'WITHDRAWAL',
    amount: new Prisma.Decimal('1000'),
    date: new Date('2026-03-10T00:00:00Z'),
    description: 'Pago',
    paymentOrderId: null,
    receiptId: null,
    bankAccount: { currency: 'ARS' },
    check: null,
    journalEntry: null,
    paymentOrderPayment: null,
    receiptPayment: null,
    ...overrides,
  };
}

type Tx = Parameters<typeof assertMovementReservable>[0];
const txWith = (r: unknown) => ({ bankMovement: { findFirst: vi.fn(async () => r) } }) as unknown as Tx;

const args = {
  companyId: 'c',
  movementId: 'mov',
  kind: 'PAYMENT_ORDER' as const,
  bankAccountId: 'cta',
  amount: new Prisma.Decimal('1000'),
  ownPaymentIds: [] as string[],
};

describe('assertMovementReservable', () => {
  it('reservar un movimiento libre pasa', async () => {
    await expect(assertMovementReservable(txWith(row()), args)).resolves.toBeUndefined();
  });

  it('reservado por otro borrador: mensaje con su número', async () => {
    const reserved = row({
      paymentOrderPayment: { id: 'otro', paymentOrder: { status: 'DRAFT', fullNumber: 'OP-00007' } },
    });
    const promise = assertMovementReservable(txWith(reserved), args);
    await expect(promise).rejects.toThrow('El movimiento está reservado por OP-00007 (borrador)');
    await expect(promise).rejects.toBeInstanceOf(UserFacingError);
  });

  it('el propio borrador puede volver a guardarlo (edición)', async () => {
    const reserved = row({
      paymentOrderPayment: { id: 'mio', paymentOrder: { status: 'DRAFT', fullNumber: 'OP-00007' } },
    });
    await expect(
      assertMovementReservable(txWith(reserved), { ...args, ownPaymentIds: ['mio'] })
    ).resolves.toBeUndefined();
  });

  it('importe distinto: mensaje de recargar', async () => {
    await expect(
      assertMovementReservable(txWith(row()), { ...args, amount: new Prisma.Decimal('999') })
    ).rejects.toThrow(
      'El movimiento bancario cambió mientras se preparaba el documento: recargá la página'
    );
  });

  it('cuenta distinta: mensaje de recargar', async () => {
    await expect(
      assertMovementReservable(txWith(row()), { ...args, bankAccountId: 'otra' })
    ).rejects.toThrow('recargá la página');
  });
});

describe('rethrowMovementTaken', () => {
  it('P2002 sobre bank_movement_id → mensaje de movimiento tomado', () => {
    const error = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
      meta: { target: ['bank_movement_id'] },
    });
    expect(() => rethrowMovementTaken(error)).toThrow('El movimiento ya está tomado por otro documento');
  });

  it('P2002 sobre otra clave única no se mapea', () => {
    const error = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
      meta: { target: ['companyId', 'number'] },
    });
    expect(() => rethrowMovementTaken(error)).not.toThrow();
  });

  it('P2002 con meta vacío no se mapea', () => {
    const error = new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
    expect(() => rethrowMovementTaken(error)).not.toThrow();
  });

  it('otros errores no se tocan', () => {
    expect(() => rethrowMovementTaken(new Error('x'))).not.toThrow();
  });
});

describe('assertChoicesBelongToDocument', () => {
  it('rechaza pagos ajenos', () => {
    expect(() => assertChoicesBelongToDocument({ ajeno: 'm' }, ['p1'])).toThrow();
    expect(() => assertChoicesBelongToDocument({ p1: 'm' }, ['p1'])).not.toThrow();
  });
});
