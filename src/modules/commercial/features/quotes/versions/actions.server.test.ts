import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

const calls: string[] = [];
const D = (n: number) => new Prisma.Decimal(n);

// Abono de 12 cuotas; al leer dentro de la transacción ya hay 12 facturadas
const quoteInTx = {
  id: 'q1',
  status: 'ACCEPTED',
  version: 1,
  subtotal: D(6720),
  vatAmount: D(1411.2),
  total: D(8131.2),
  globalDiscountPercent: null,
  globalDiscountAmount: null,
  lines: [
    {
      id: 'l1',
      productId: 'p1',
      description: 'Abono mensual',
      billingMode: 'FIXED',
      quantity: D(12),
      unitPrice: D(560),
      vatRate: D(21),
      discountPercent: null,
      discountAmount: null,
      subtotal: D(6720),
      vatAmount: D(1411.2),
      total: D(8131.2),
      invoicedQty: D(12),
    },
  ],
};

const tx = {
  $queryRaw: vi.fn(async () => {
    calls.push('lock');
    return [];
  }),
  quote: {
    findFirst: vi.fn(async () => {
      calls.push('read');
      return quoteInTx;
    }),
    update: vi.fn(async () => ({})),
  },
  quoteVersion: { create: vi.fn(async () => ({})) },
  quoteLine: { update: vi.fn(async () => ({})) },
};

const prismaQuoteFindFirst = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    quote: { findFirst: prismaQuoteFindFirst },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));

const { createQuoteVersion } = await import('./actions.server');

describe('createQuoteVersion', () => {
  beforeEach(() => {
    calls.length = 0;
    vi.clearAllMocks();
  });

  it('reads the quote inside the transaction, after locking it', async () => {
    await createQuoteVersion('q1', { changes: [{ lineId: 'l1', addQuantity: 0, newUnitPrice: 600 }] });
    expect(prismaQuoteFindFirst).not.toHaveBeenCalled();
    expect(calls).toEqual(['lock', 'read']);
  });

  it('decides the status with the invoiced quantities read under the lock', async () => {
    // Solo cambia el precio y las 12 cuotas ya están facturadas: queda completado
    await createQuoteVersion('q1', { changes: [{ lineId: 'l1', addQuantity: 0, newUnitPrice: 600 }] });
    expect(tx.quote.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'COMPLETED', version: 2 }) }),
    );
  });
});
