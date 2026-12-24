import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  crmOpportunity: { findFirst: vi.fn(), findMany: vi.fn() },
  quote: { findMany: vi.fn() },
  lead: { findMany: vi.fn() },
  contractor: { findMany: vi.fn() },
};

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
const getEntityFollowup = vi.fn();
vi.mock('@/modules/commercial/features/followup/queries.server', () => ({ getEntityFollowup }));
const { checkPermission } = await import('@/shared/lib/permissions');
const { getOpportunityDetail, getEntityOpportunities, getOpportunityOwnerOptions } = await import('./queries.server');

const row = (extra: Record<string, unknown> = {}) => ({
  id: 'o1', name: 'Opp', stage: 'CONTACT', amount: { toString: () => '100.00' }, currency: 'ARS',
  expectedCloseDate: null, stageChangedAt: new Date('2026-12-20T12:00:00Z'), closedAt: null,
  lead: { id: 'l1', name: 'ACME' }, contractor: null, leadId: 'l1', contractorId: null,
  lossReason: null, lossNote: null, commitments: [], activities: [], quotes: [], ...extra,
});

describe('getOpportunityDetail', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(checkPermission).mockResolvedValue({ allowed: true });
    db.quote.findMany.mockResolvedValue([]);
    getEntityFollowup.mockResolvedValue({ activities: [], commitments: [], emails: [] });
  });

  it('devuelve null si la oportunidad no es de la empresa', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(null);
    expect(await getOpportunityDetail('x')).toBeNull();
    expect(db.crmOpportunity.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'x', companyId: 'c1' } })
    );
  });

  it('con permiso de seguimiento incluye el seguimiento filtrado por oportunidad', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(row());
    const detail = await getOpportunityDetail('o1');
    expect(getEntityFollowup).toHaveBeenCalledWith({ kind: 'lead', id: 'l1' }, { opportunityId: 'o1' });
    expect(detail?.followup).not.toBeNull();
    expect(detail?.amountManual).toBe(100);
  });

  it('sin permiso de seguimiento no lo consulta ni redirige: followup null', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(row());
    vi.mocked(checkPermission).mockImplementation(async (module) => ({ allowed: module !== 'commercial.followup' }));
    const detail = await getOpportunityDetail('o1');
    expect(getEntityFollowup).not.toHaveBeenCalled();
    expect(detail?.followup).toBeNull();
    expect(checkPermission).toHaveBeenCalledWith('commercial.followup', 'view');
  });

  it('sin permiso de presupuestos: quotes y linkableQuotes son null y no consulta presupuestos', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(row());
    vi.mocked(checkPermission).mockImplementation(async (module) => ({ allowed: module !== 'commercial.quotes' }));
    const detail = await getOpportunityDetail('o1');
    expect(checkPermission).toHaveBeenCalledWith('commercial.quotes', 'view');
    expect(db.quote.findMany).not.toHaveBeenCalled();
    expect(detail?.quotes).toBeNull();
    expect(detail?.linkableQuotes).toBeNull();
    expect(detail?.amount).not.toBeUndefined();
  });

  it('con permiso de presupuestos: quotes y linkableQuotes vienen como listas', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(row());
    const detail = await getOpportunityDetail('o1');
    expect(db.quote.findMany).toHaveBeenCalledTimes(2);
    expect(detail?.quotes).toEqual([]);
    expect(detail?.linkableQuotes).toEqual([]);
  });

  it('los presupuestos vinculables son los del mismo lead/cliente sin oportunidad, máximo 20', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(row({ contractorId: 'k1' }));
    db.quote.findMany.mockResolvedValue([
      { id: 'q1', number: 'P-1', status: 'SENT', total: { toString: () => '10.5' }, currency: 'ARS', issueDate: new Date('2026-12-01T00:00:00Z') },
    ]);
    const detail = await getOpportunityDetail('o1');
    const linkableCall = db.quote.findMany.mock.calls.find(([a]) => a.where.opportunityId === null);
    expect(linkableCall?.[0]).toMatchObject({
      where: { companyId: 'c1', OR: [{ leadId: 'l1' }, { contractorId: 'k1' }] },
      take: 20,
      orderBy: { createdAt: 'desc' },
    });
    expect(detail?.linkableQuotes?.[0]).toMatchObject({ total: 10.5, issueDate: '2026-12-01' });
  });
});

describe('getEntityOpportunities', () => {
  it('separa abiertas y cerradas', async () => {
    vi.mocked(checkPermission).mockResolvedValue({ allowed: true });
    db.crmOpportunity.findMany.mockResolvedValue([row(), row({ id: 'o2', stage: 'WON', closedAt: new Date('2026-12-20T12:00:00Z') })]);
    const result = await getEntityOpportunities({ kind: 'lead', id: 'l1' });
    expect(result.open.map((c) => c.id)).toEqual(['o1']);
    expect(result.closed.map((c) => c.id)).toEqual(['o2']);
    expect(db.crmOpportunity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'c1', leadId: 'l1' } })
    );
  });
});

describe('getOpportunityOwnerOptions', () => {
  it('busca leads activos no convertidos y clientes activos, máximo 20', async () => {
    vi.mocked(checkPermission).mockResolvedValue({ allowed: true });
    db.lead.findMany.mockResolvedValue([{ id: 'l1', name: 'Beta' }]);
    db.contractor.findMany.mockResolvedValue([{ id: 'k1', name: 'Alfa' }]);
    const result = await getOpportunityOwnerOptions('al');
    expect(result).toEqual([
      { kind: 'client', id: 'k1', name: 'Alfa' },
      { kind: 'lead', id: 'l1', name: 'Beta' },
    ]);
    expect(db.lead.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true, convertedToClientId: null, status: { in: ['NEW', 'CONTACTED'] } }),
        take: 20,
      })
    );
    expect(db.contractor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ isActive: true }), take: 20 })
    );
  });
});
