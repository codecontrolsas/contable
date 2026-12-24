import { beforeEach, describe, expect, it, vi } from 'vitest';

const recordCrmEvent = vi.fn(async () => undefined);
const transferLeadFollowupToClient = vi.fn(async () => undefined);

const tx = {
  quote: {
    findMany: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(async () => ({})),
  },
  lead: { findFirst: vi.fn(), update: vi.fn(async () => ({})) },
  contractor: { create: vi.fn(async () => ({ id: 'cl1' })) },
};
const quoteFindFirst = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    quote: { findFirst: quoteFindFirst, findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/modules/commercial/shared/followup/events.server', () => ({ recordCrmEvent }));
vi.mock('@/modules/commercial/shared/followup/transfer.server', () => ({ transferLeadFollowupToClient }));

const { updateQuoteStatus, getQuotesPaginated, createCustomerFromLead } = await import('./actions.server');

describe('presupuestos: eventos del historial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updateQuoteStatus(SENT) registra QUOTE_SENT con el lead del presupuesto', async () => {
    quoteFindFirst.mockResolvedValue({
      id: 'q1',
      status: 'DRAFT',
      number: 'P-0007',
      contractorId: null,
      leadId: 'l1',
      lines: [{ id: 'x' }],
    });
    await updateQuoteStatus('q1', 'SENT');
    expect(tx.quote.update).toHaveBeenCalled();
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        companyId: 'c1',
        leadId: 'l1',
        contractorId: null,
        quoteId: 'q1',
        event: 'QUOTE_SENT',
        summary: 'Presupuesto P-0007 enviado',
        createdBy: 'u1',
      }),
    );
  });

  it('checkExpiredQuotes registra QUOTE_EXPIRED una vez por presupuesto vencido, y nada la segunda vez', async () => {
    tx.quote.findMany.mockResolvedValueOnce([
      { id: 'q1', number: 'P-0001', leadId: 'l1', contractorId: null },
      { id: 'q2', number: 'P-0002', leadId: null, contractorId: 'cl9' },
    ]);
    tx.quote.updateMany.mockResolvedValueOnce({ count: 2 });
    await getQuotesPaginated({});
    expect(tx.quote.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['q1', 'q2'] }, status: 'SENT' },
      data: { status: 'EXPIRED' },
    });
    expect(recordCrmEvent).toHaveBeenCalledTimes(2);
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ quoteId: 'q2', contractorId: 'cl9', event: 'QUOTE_EXPIRED', summary: 'Presupuesto P-0002 vencido' }),
    );

    recordCrmEvent.mockClear();
    tx.quote.findMany.mockResolvedValueOnce([]);
    await getQuotesPaginated({});
    expect(recordCrmEvent).not.toHaveBeenCalled();
  });

  it('createCustomerFromLead traspasa el seguimiento dentro de la transacción', async () => {
    tx.lead.findFirst.mockResolvedValue({ id: 'l1' });
    await createCustomerFromLead('l1', 'q1', { name: 'Acme', taxId: '30', taxCondition: 'EXENTO' });
    expect(transferLeadFollowupToClient).toHaveBeenCalledWith(tx, {
      companyId: 'c1',
      leadId: 'l1',
      contractorId: 'cl1',
      createdBy: 'u1',
    });
  });
});
