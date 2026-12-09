import { beforeEach, describe, expect, it, vi } from 'vitest';

const granted = new Set<string>();
const findMany = vi.fn();

vi.mock('@/shared/lib/permissions', () => ({
  checkPermission: vi.fn(async (module: string, action: string) => {
    if (!granted.has(`${module}:${action}`)) throw new Error('NEXT_REDIRECT');
  }),
  checkAnyPermission: vi.fn(async (perms: Array<{ module: string; action: string }>) =>
    perms.some((p) => granted.has(`${p.module}:${p.action}`)),
  ),
}));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { quote: { findMany } } }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));

const { getCustomerPendingQuoteLines } = await import('./actions.server');

const acceptedQuote = {
  id: 'q1',
  number: 'PRE-0007',
  version: 1,
  currency: 'USD',
  globalDiscountPercent: null,
  globalDiscountAmount: null,
  lines: [
    {
      id: 'l1',
      productId: 'p1',
      description: 'Abono mensual',
      billingMode: 'FIXED',
      quantity: 12,
      invoicedQty: 4,
      unitPrice: 560,
      vatRate: 21,
      discountPercent: null,
      discountAmount: null,
    },
  ],
};

describe('getCustomerPendingQuoteLines permissions', () => {
  beforeEach(() => {
    granted.clear();
    findMany.mockReset().mockResolvedValue([acceptedQuote]);
  });

  it('user who can only edit invoices gets the pending lines', async () => {
    granted.add('commercial.invoices:update');
    const lines = await getCustomerPendingQuoteLines('cust-1');
    expect(lines).toHaveLength(1);
    expect(lines[0].pending).toBe(8);
  });

  it('user who can create invoices gets the pending lines', async () => {
    granted.add('commercial.invoices:create');
    expect(await getCustomerPendingQuoteLines('cust-1')).toHaveLength(1);
  });

  it('user without create or update gets nothing and is not redirected', async () => {
    granted.add('commercial.invoices:view');
    expect(await getCustomerPendingQuoteLines('cust-1')).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
