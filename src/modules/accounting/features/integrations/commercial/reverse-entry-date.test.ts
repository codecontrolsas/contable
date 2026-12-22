import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

const { reverseJournalEntryForDocument } = await import('./index');

function buildTx() {
  const create = vi.fn(async () => ({ id: 'contraasiento' }));
  const tx = {
    journalEntry: {
      findFirst: vi.fn(async () => ({
        id: 'asiento',
        status: 'POSTED',
        lines: [
          { accountId: 'a', debit: 100, credit: 0, description: null, customerId: null, supplierId: null, costCenterId: null, currency: 'ARS', originalAmount: null, exchangeRate: null },
          { accountId: 'b', debit: 0, credit: 100, description: null, customerId: null, supplierId: null, costCenterId: null, currency: 'ARS', originalAmount: null, exchangeRate: null },
        ],
      })),
      create,
      update: vi.fn(async () => ({})),
    },
    accountingSettings: { findUnique: vi.fn(async () => ({ lockedUntilDate: null })) },
    fiscalYear: { findFirst: vi.fn(async () => null) },
    accountingPeriod: { findFirst: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => [{ last_entry_number: 9 }]),
  };
  return { tx, create };
}

const input = { entryId: 'asiento', companyId: 'c', userId: 'u', description: 'Reversión' };

describe('reverseJournalEntryForDocument', () => {
  it('el contraasiento usa la fecha recibida', async () => {
    const { tx, create } = buildTx();
    const date = new Date('2026-03-10T12:00:00Z');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await reverseJournalEntryForDocument({ ...input, date }, tx as any);
    expect(create.mock.calls[0]).toEqual([expect.objectContaining({ data: expect.objectContaining({ date }) })]);
  });

  it('sin fecha, el contraasiento se fecha hoy', async () => {
    const { tx, create } = buildTx();
    const before = Date.now();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await reverseJournalEntryForDocument(input, tx as any);
    const args = create.mock.calls[0] as unknown as [{ data: { date: Date } }];
    expect(args[0].data.date.getTime()).toBeGreaterThanOrEqual(before);
  });
});
