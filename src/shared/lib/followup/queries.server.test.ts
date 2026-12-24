import { beforeEach, describe, expect, it, vi } from 'vitest';
import moment from 'moment';

const db = {
  crmCommitment: { findMany: vi.fn() },
  crmEmail: { findMany: vi.fn() },
  lead: { findMany: vi.fn() },
};

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
const { getFollowupOverview } = await import('./queries.server');

const TODAY = '2026-12-23';
const lead = { id: 'l1', name: 'ACME' };
const commitment = (id: string, party: 'US' | 'THEM', due: string) => ({
  id, description: id, party, dueDate: new Date(due + 'T00:00:00.000Z'), lead, contractor: null,
});
const email = (id: string, status: 'PENDING' | 'SENT', extra: Record<string, unknown> = {}) => ({
  id, subject: id, toEmail: null, body: 'b', status, sendOn: null, sentAt: null, createdAt: new Date('2026-12-01T12:00:00Z'),
  lead, contractor: null, ...extra,
});

describe('getFollowupOverview', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.crmCommitment.findMany.mockResolvedValue([]);
    db.crmEmail.findMany.mockResolvedValue([]);
    db.lead.findMany.mockResolvedValue([]);
  });

  it('clasifica los compromisos: vencido, hoy, próximo y esperando de ellos', async () => {
    db.crmCommitment.findMany.mockResolvedValue([
      commitment('hoy', 'US', TODAY),
      commitment('ayer', 'US', '2026-12-22'),
      commitment('prox', 'US', '2026-12-25'),
      commitment('lejos', 'US', '2027-02-01'),
      commitment('ellos1', 'THEM', '2026-12-20'),
      commitment('ellos2', 'THEM', '2026-12-30'),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.today.map((c) => c.id)).toEqual(['hoy']);
    expect(r.overdue.map((c) => c.id)).toEqual(['ayer']);
    expect(r.upcoming.map((c) => c.id)).toEqual(['prox']);
    expect(r.waitingOnThem.map((c) => c.id)).toEqual(['ellos1', 'ellos2']);
    expect(r.today[0]).toMatchObject({ dueDate: TODAY, target: { kind: 'lead', id: 'l1', name: 'ACME' } });
  });

  it('el target es client si tiene contractor', async () => {
    db.crmCommitment.findMany.mockResolvedValue([
      { ...commitment('x', 'US', TODAY), lead: null, contractor: { id: 'k1', name: 'Cliente' } },
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.today[0].target).toEqual({ kind: 'client', id: 'k1', name: 'Cliente' });
  });

  it('aplica la visibilidad en compromisos y correos, y consulta una vez por sección', async () => {
    await getFollowupOverview('c1', TODAY);
    for (const model of [db.crmCommitment, db.crmEmail]) {
      expect(model.findMany).toHaveBeenCalledTimes(1);
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ companyId: 'c1', AND: [expect.objectContaining({ OR: expect.any(Array) })] }) })
      );
    }
    expect(db.lead.findMany).toHaveBeenCalledTimes(1);
  });

  it('correos: SENT hace 8 días sin respuesta sí, hace 6 no; los pendientes vencidos van primero', async () => {
    const ago = (d: number) => moment.utc(TODAY + 'T15:00:00Z').subtract(d, 'days').toDate();
    db.crmEmail.findMany.mockResolvedValue([
      email('sent8', 'SENT', { sentAt: ago(8) }),
      email('sent6', 'SENT', { sentAt: ago(6) }),
      email('futuro', 'PENDING', { sendOn: new Date('2026-12-28T00:00:00Z') }),
      email('vencido', 'PENDING', { sendOn: new Date('2026-12-20T00:00:00Z') }),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.emailsNoReply.map((e) => e.id)).toEqual(['sent8']);
    expect(r.emailsToSend.map((e) => e.id)).toEqual(['vencido', 'futuro']);
    expect(r.emailsToSend[0].sendOn).toBe('2026-12-20');
  });

  it('leads sin próximo paso: devuelve los de la consulta', async () => {
    db.lead.findMany.mockResolvedValue([
      { id: 'l9', name: 'Sin paso', status: 'NEW', crmActivities: [{ occurredAt: new Date('2026-12-01T10:00:00Z') }] },
      { id: 'l8', name: 'Nunca', status: 'CONTACTED', crmActivities: [] },
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.leadsWithoutNextStep).toEqual([
      { id: 'l9', name: 'Sin paso', status: 'NEW', lastContactAt: new Date('2026-12-01T10:00:00Z') },
      { id: 'l8', name: 'Nunca', status: 'CONTACTED', lastContactAt: null },
    ]);
    expect(db.lead.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'c1', isActive: true,
          crmCommitments: { none: { status: 'PENDING', party: 'US' } },
        }),
      })
    );
  });
});
