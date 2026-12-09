import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));

const { applyQuoteInvoicing } = await import('./quote-invoicing.server');

const calls: string[] = [];
const quoteLine = {
  id: 'l1',
  quoteId: 'q1',
  productId: 'p1',
  billingMode: 'FIXED' as const,
  quantity: new Prisma.Decimal(12),
  invoicedQty: new Prisma.Decimal(4),
  quote: { companyId: 'c1', contractorId: 'cust1', status: 'ACCEPTED', number: 'PRE-0007', currency: 'USD' },
};

function makeTx(versions: Array<{ createdAt: Date; quote: { number: string } }> = []) {
  return {
    $queryRaw: vi.fn(async () => {
      calls.push('lock');
      return [];
    }),
    quoteLine: {
      findMany: vi.fn(async () => {
        calls.push('read lines');
        return [quoteLine];
      }),
      update: vi.fn(async () => {
        calls.push('count');
        return { ...quoteLine, invoicedQty: new Prisma.Decimal(5) };
      }),
    },
    quoteVersion: { findMany: vi.fn(async () => versions) },
    quote: {
      findFirst: vi.fn(async () => ({
        status: 'ACCEPTED',
        closedManually: false,
        lines: [{ billingMode: 'FIXED', quantity: new Prisma.Decimal(12), invoicedQty: new Prisma.Decimal(5) }],
      })),
      update: vi.fn(),
    },
  };
}

const ctx = { companyId: 'c1', customerId: 'cust1', currency: 'USD' };
const lines = [{ quoteLineId: 'l1', productId: 'p1', quantity: 1 }];

describe('applyQuoteInvoicing', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('locks the quotes before counting, so a new version cannot interleave', async () => {
    const tx = makeTx();
    await applyQuoteInvoicing(tx as never, ctx, lines, 1);
    expect(calls.indexOf('lock')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('lock')).toBeLessThan(calls.indexOf('count'));
  });

  it('locks the quotes before returning quantities on cancel', async () => {
    const tx = makeTx();
    await applyQuoteInvoicing(tx as never, ctx, lines, -1);
    expect(calls.indexOf('lock')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('lock')).toBeLessThan(calls.indexOf('count'));
  });

  it('rejects confirming a draft saved before a new version of its quote', async () => {
    const tx = makeTx([{ createdAt: new Date('2026-12-08T11:00:00Z'), quote: { number: 'PRE-0007' } }]);
    await expect(
      applyQuoteInvoicing(tx as never, ctx, lines, 1, { draftSavedAt: new Date('2026-12-08T10:00:00Z') }),
    ).rejects.toThrow('El presupuesto PRE-0007 tiene una versión nueva desde que se guardó este borrador');
    expect(tx.quoteLine.update).not.toHaveBeenCalled();
  });
});
