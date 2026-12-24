import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  crmActivity: { findMany: vi.fn() },
  crmCommitment: { findMany: vi.fn() },
  crmEmail: { findMany: vi.fn() },
  quote: { findMany: vi.fn() },
};

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
const { checkPermission } = await import('@/shared/lib/permissions');
const { getEntityFollowup, getFollowupQuoteOptions } = await import('./queries.server');

describe('getEntityFollowup', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.crmActivity.findMany.mockResolvedValue([]);
    db.crmCommitment.findMany.mockResolvedValue([]);
    db.crmEmail.findMany.mockResolvedValue([]);
    db.quote.findMany.mockResolvedValue([]);
  });

  it('para un cliente filtra por contractorId y exige permiso de ver', async () => {
    await getEntityFollowup({ kind: 'client', id: 'k1' });
    expect(checkPermission).toHaveBeenCalledWith('commercial.followup', 'view', expect.anything());
    for (const model of [db.crmActivity, db.crmCommitment, db.crmEmail]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ companyId: 'c1', contractorId: 'k1' }) })
      );
    }
  });

  it('para un lead filtra por leadId y limita el historial a 100', async () => {
    await getEntityFollowup({ kind: 'lead', id: 'l1' });
    expect(db.crmActivity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ leadId: 'l1' }),
        orderBy: { occurredAt: 'desc' },
        take: 100,
      })
    );
    expect(db.crmEmail.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: { not: 'DISCARDED' } }) })
    );
  });

  it('con opportunityId filtra actividades, compromisos y correos por esa oportunidad', async () => {
    await getEntityFollowup({ kind: 'lead', id: 'l1' }, { opportunityId: 'o1' });
    for (const model of [db.crmActivity, db.crmCommitment, db.crmEmail]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ leadId: 'l1', opportunityId: 'o1' }) })
      );
    }
  });

  it('sin opportunityId no agrega el filtro', async () => {
    await getEntityFollowup({ kind: 'lead', id: 'l1' });
    expect(db.crmActivity.findMany.mock.calls[0][0].where).not.toHaveProperty('opportunityId');
  });

  it('trae los pendientes y los cumplidos de los últimos 30 días', async () => {
    await getEntityFollowup({ kind: 'lead', id: 'l1' });
    const { where } = db.crmCommitment.findMany.mock.calls[0][0];
    expect(where.OR).toEqual([
      { status: 'PENDING' },
      { status: 'DONE', completedAt: { gte: expect.any(Date) } },
    ]);
  });

  it('devuelve las fechas sin hora como claves y los correos pendientes primero', async () => {
    db.crmCommitment.findMany.mockResolvedValue([
      {
        id: 'm1', description: 'Enviar', party: 'US', dueDate: new Date('2026-12-27T00:00:00.000Z'),
        status: 'PENDING', completedAt: null, contactId: null, contact: null, emailId: null,
      },
    ]);
    db.crmEmail.findMany.mockResolvedValue([
      { id: 'e1', subject: 'A', body: 'b', toEmail: null, status: 'SENT', sendOn: null, sentAt: new Date('2026-12-20T10:00:00.000Z'),
        repliedAt: null, replySummary: null, contactId: null, contact: null, quoteId: null, createdAt: new Date('2026-12-19T10:00:00.000Z') },
      { id: 'e2', subject: 'B', body: 'b', toEmail: 'x@y.com', status: 'PENDING', sendOn: new Date('2026-12-28T00:00:00.000Z'), sentAt: null,
        repliedAt: null, replySummary: null, contactId: null, contact: null, quoteId: null, createdAt: new Date('2026-12-18T10:00:00.000Z') },
    ]);
    const result = await getEntityFollowup({ kind: 'lead', id: 'l1' });
    expect(result.commitments[0].dueDate).toBe('2026-12-27');
    expect(result.emails.map((e) => e.id)).toEqual(['e2', 'e1']);
    expect(result.emails[0].sendOn).toBe('2026-12-28');
  });

  it('getFollowupQuoteOptions lista los presupuestos de la empresa', async () => {
    db.quote.findMany.mockResolvedValue([{ id: 'q1', number: 'P-0012', status: 'SENT' }]);
    const result = await getFollowupQuoteOptions({ kind: 'client', id: 'k1' });
    expect(result).toEqual([{ id: 'q1', number: 'P-0012', status: 'SENT' }]);
    expect(db.quote.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: 'c1', contractorId: 'k1' }) })
    );
  });
});
