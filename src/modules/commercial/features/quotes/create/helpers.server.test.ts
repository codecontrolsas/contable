import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = { crmOpportunity: { findMany: vi.fn() } };

vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
const { checkPermission } = await import('@/shared/lib/permissions');
const { getOpportunitiesForQuote } = await import('./helpers.server');

describe('getOpportunitiesForQuote', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(checkPermission).mockResolvedValue({ allowed: true } as never);
    db.crmOpportunity.findMany.mockResolvedValue([{ id: 'o1', name: 'Flota' }]);
  });

  it('sin permiso de ver oportunidades devuelve null sin consultar', async () => {
    vi.mocked(checkPermission).mockImplementation((async (module: string) => ({
      allowed: module !== 'commercial.opportunities',
    })) as never);
    await expect(getOpportunitiesForQuote({ kind: 'lead', id: 'l1' })).resolves.toBeNull();
    expect(db.crmOpportunity.findMany).not.toHaveBeenCalled();
  });

  it('exige ver presupuestos y trae las abiertas del lead', async () => {
    await expect(getOpportunitiesForQuote({ kind: 'lead', id: 'l1' })).resolves.toEqual([{ id: 'o1', name: 'Flota' }]);
    expect(checkPermission).toHaveBeenCalledWith('commercial.quotes', 'view', { redirect: true });
    expect(db.crmOpportunity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'c1', leadId: 'l1', OR: [{ stage: { in: ['CONTACT', 'QUOTE_SENT', 'NEGOTIATION'] } }] },
      })
    );
  });

  it('para un cliente filtra por contractorId e incluye la oportunidad actual aunque esté cerrada', async () => {
    await getOpportunitiesForQuote({ kind: 'client', id: 'k1' }, 'o9');
    const where = db.crmOpportunity.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ contractorId: 'k1' });
    expect(where.OR).toContainEqual({ id: 'o9' });
  });
});
