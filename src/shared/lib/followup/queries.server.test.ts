import { beforeEach, describe, expect, it, vi } from 'vitest';
import moment from 'moment';

const db = {
  crmCommitment: { findMany: vi.fn() },
  crmEmail: { findMany: vi.fn() },
  lead: { findMany: vi.fn() },
  quote: { findMany: vi.fn() },
  crmSubscription: { findMany: vi.fn() },
};
const getOpportunityBoard = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('./opportunities.server', () => ({ getOpportunityBoard }));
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
    db.quote.findMany.mockResolvedValue([]);
    db.crmSubscription.findMany.mockResolvedValue([]);
    getOpportunityBoard.mockResolvedValue({ open: { CONTACT: [], QUOTE_SENT: [], NEGOTIATION: [] }, won: [], lost: [] });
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

describe('getFollowupOverview: etiqueta de secuencia', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.crmCommitment.findMany.mockResolvedValue([]);
    db.crmEmail.findMany.mockResolvedValue([]);
    db.lead.findMany.mockResolvedValue([]);
    db.quote.findMany.mockResolvedValue([]);
    db.crmSubscription.findMany.mockResolvedValue([]);
    getOpportunityBoard.mockResolvedValue({ open: { CONTACT: [], QUOTE_SENT: [], NEGOTIATION: [] }, won: [], lost: [] });
  });

  it('CommitmentRow.sequenceTag sale como "<secuencia> <n>/<total>"; null si no es de una secuencia', async () => {
    db.crmCommitment.findMany.mockResolvedValue([
      { ...commitment('paso', 'US', TODAY), sequenceStep: 1, sequenceRun: { sequence: { name: 'Lead nuevo', _count: { steps: 3 } } } },
      commitment('comun', 'US', TODAY),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.today.map((c) => [c.id, c.sequenceTag])).toEqual([
      ['paso', 'Lead nuevo 1/3'],
      ['comun', null],
    ]);
  });
});

describe('getFollowupOverview: oportunidades y presupuestos', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.crmCommitment.findMany.mockResolvedValue([]);
    db.crmEmail.findMany.mockResolvedValue([]);
    db.lead.findMany.mockResolvedValue([]);
    db.quote.findMany.mockResolvedValue([]);
    db.crmSubscription.findMany.mockResolvedValue([]);
    getOpportunityBoard.mockResolvedValue({ open: { CONTACT: [], QUOTE_SENT: [], NEGOTIATION: [] }, won: [], lost: [] });
  });
  const ago = (days: number) => moment.utc(TODAY + 'T15:00:00Z').subtract(days, 'days').toDate();
  /** Los presupuestos guardan timestamps: medianoche argentina = 03:00Z */
  const day = (key: string) => new Date(key + 'T03:00:00.000Z');
  const quote = (id: string, extra: Record<string, unknown> = {}) => ({
    id, number: 'P-' + id, status: 'SENT', total: '1500.50', currency: 'ARS', issueDate: day('2026-11-01'),
    expirationDate: null, crmActivities: [], lead, contractor: null, ...extra,
  });
  const card = (id: string, stalled: boolean) => ({ id, stalled: stalled ? { kind: 'no_next_step', label: 'Sin próximo paso' } : null });

  it('oportunidades trabadas: solo las abiertas con trabada, en el orden del tablero', async () => {
    getOpportunityBoard.mockResolvedValue({
      open: { CONTACT: [card('a', true), card('b', false)], QUOTE_SENT: [card('c', true)], NEGOTIATION: [] },
      won: [card('w', true)], lost: [],
    });
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.stalledOpportunities.map((o) => o.id)).toEqual(['a', 'c']);
    expect(getOpportunityBoard).toHaveBeenCalledWith('c1', TODAY);
  });

  it('presupuestos sin respuesta: enviado hace 8 días sí, hace 7 no', async () => {
    db.quote.findMany.mockResolvedValue([
      quote('hace7', { crmActivities: [{ occurredAt: ago(7) }] }),
      quote('hace8', { crmActivities: [{ occurredAt: ago(8) }] }),
      quote('hace9', { crmActivities: [{ occurredAt: ago(9) }] }),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.quotesNoReply.map((q) => q.id)).toEqual(['hace9', 'hace8']);
    expect(r.quotesNoReply[1]).toEqual({
      id: 'hace8', number: 'P-hace8', status: 'SENT', total: 1500.5, currency: 'ARS',
      sentOn: '2026-12-15', expirationDate: null, target: { kind: 'lead', id: 'l1', name: 'ACME' },
    });
  });

  it('presupuesto enviado antes de la Fase 1 (sin evento) usa issueDate', async () => {
    db.quote.findMany.mockResolvedValue([
      quote('viejo', { issueDate: day('2026-12-10') }),
      quote('reciente', { issueDate: day('2026-12-20') }),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.quotesNoReply.map((q) => q.id)).toEqual(['viejo']);
    expect(r.quotesNoReply[0].sentOn).toBe('2026-12-10');
  });

  it('presupuestos por vencer: vence en 7 días sí, en 8 no, ayer no; orden por vencimiento', async () => {
    db.quote.findMany.mockResolvedValue([
      quote('en7', { expirationDate: day('2026-12-30') }),
      quote('hoy', { expirationDate: day(TODAY) }),
      quote('en8', { expirationDate: day('2026-12-31') }),
      quote('ayer', { expirationDate: day('2026-12-22') }),
      quote('sin', { expirationDate: null }),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.quotesExpiring.map((q) => q.id)).toEqual(['hoy', 'en7']);
    expect(r.quotesExpiring[0].expirationDate).toBe(TODAY);
  });

  it('un presupuesto que vence el día +7 (guardado a las 03:00Z) entra en la consulta y en la lista', async () => {
    db.quote.findMany.mockResolvedValue([
      quote('en7', { expirationDate: new Date('2026-12-30T03:00:00.000Z') }),
      quote('en7-tarde', { expirationDate: new Date('2026-12-31T01:00:00.000Z') }),
      quote('en8', { expirationDate: new Date('2026-12-31T03:00:00.000Z') }),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.quotesExpiring.map((q) => q.id)).toEqual(['en7', 'en7-tarde']);
    expect(r.quotesExpiring[1].expirationDate).toBe('2026-12-30');
    const { where } = db.quote.findMany.mock.calls[0][0];
    // cota superior exclusiva: el primer instante del día +8 (UTC), para no cortar los timestamps del día +7
    expect(where.OR[1].expirationDate).toEqual({ gte: new Date(TODAY + 'T00:00:00.000Z'), lt: new Date('2026-12-31T00:00:00.000Z') });
  });

  it('la fecha de envío sin evento es el día argentino de issueDate', async () => {
    db.quote.findMany.mockResolvedValue([quote('tarde', { issueDate: new Date('2026-12-25T01:30:00Z') })]);
    const r = await getFollowupOverview('c1', '2027-01-05');
    expect(r.quotesNoReply[0].sentOn).toBe('2026-12-24');
  });

  it('la fecha de envío sale solo del evento QUOTE_SENT más reciente', async () => {
    await getFollowupOverview('c1', TODAY);
    const { select } = db.quote.findMany.mock.calls[0][0];
    expect(select.crmActivities).toEqual({
      where: { type: 'SYSTEM', systemEvent: 'QUOTE_SENT' },
      orderBy: { occurredAt: 'desc' },
      take: 1,
      select: { occurredAt: true },
    });
  });

  it('los presupuestos respetan la visibilidad de leads y se piden en una sola consulta', async () => {
    await getFollowupOverview('c1', TODAY);
    expect(db.quote.findMany).toHaveBeenCalledTimes(1);
    expect(db.quote.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'c1', status: 'SENT', AND: [expect.objectContaining({ OR: expect.any(Array) })],
        }),
      })
    );
  });
});

describe('getFollowupOverview: abonos por vencer', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.crmCommitment.findMany.mockResolvedValue([]);
    db.crmEmail.findMany.mockResolvedValue([]);
    db.lead.findMany.mockResolvedValue([]);
    db.quote.findMany.mockResolvedValue([]);
    db.crmSubscription.findMany.mockResolvedValue([]);
    getOpportunityBoard.mockResolvedValue({ open: { CONTACT: [], QUOTE_SENT: [], NEGOTIATION: [] }, won: [], lost: [] });
  });
  const contractor = { id: 'k1', name: 'Cliente SA' };
  const sub = (id: string, end: string, opportunities: { id: string }[] = []) => ({
    id, name: 'Abono ' + id, endDate: new Date(end + 'T00:00:00.000Z'), contractor, opportunities,
  });

  it('arma el abono a 10 días y el vencido con renovación abierta, por vencimiento; excluye el vencido sin renovación', async () => {
    db.crmSubscription.findMany.mockResolvedValue([
      sub('vencido', '2026-12-20', [{ id: 'op1' }]),
      sub('noRenovado', '2026-12-10'),
      sub('en10', '2027-01-02', [{ id: 'op2' }]),
      sub('hoy', TODAY),
    ]);
    const r = await getFollowupOverview('c1', TODAY);
    expect(r.subscriptionsDue).toEqual([
      { id: 'vencido', name: 'Abono vencido', client: { kind: 'client', id: 'k1', name: 'Cliente SA' }, endDate: '2026-12-20', renewalOpportunityId: 'op1', overdue: true },
      { id: 'hoy', name: 'Abono hoy', client: { kind: 'client', id: 'k1', name: 'Cliente SA' }, endDate: TODAY, renewalOpportunityId: null, overdue: false },
      { id: 'en10', name: 'Abono en10', client: { kind: 'client', id: 'k1', name: 'Cliente SA' }, endDate: '2027-01-02', renewalOpportunityId: 'op2', overdue: false },
    ]);
  });

  it('solo pide abonos vigentes de la empresa que vencen dentro del aviso', async () => {
    await getFollowupOverview('c1', TODAY);
    const { where } = db.crmSubscription.findMany.mock.calls[0][0];
    expect(where).toEqual({ companyId: 'c1', status: 'ACTIVE', endDate: { lte: new Date('2027-01-22T00:00:00.000Z') } });
  });
});
