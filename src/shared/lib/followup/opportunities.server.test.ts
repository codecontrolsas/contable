import { beforeEach, describe, expect, it, vi } from 'vitest';
import moment from 'moment';

const db = { crmOpportunity: { findMany: vi.fn() } };

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
const { getOpportunityBoard } = await import('./opportunities.server');

const TODAY = '2026-12-23';
const lead = { id: 'l1', name: 'ACME' };
const opp = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  stage: 'CONTACT',
  amount: null,
  currency: 'ARS',
  expectedCloseDate: null,
  stageChangedAt: new Date('2026-12-20T12:00:00Z'),
  closedAt: null,
  subscriptionId: null,
  lead,
  contractor: null,
  commitments: [],
  activities: [],
  quotes: [],
  ...extra,
});
const due = (key: string) => [{ id: 'c1', description: 'Llamar', dueDate: new Date(key + 'T00:00:00.000Z') }];

const stepOf = (n: number, name = 'Presupuesto enviado') => ({
  id: 'c1', description: 'Llamar: Confirmar', dueDate: new Date('2026-12-30T00:00:00.000Z'),
  sequenceStep: n, sequenceRun: { sequence: { name, _count: { steps: 3 } } },
});

describe('nextStepTag', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('arma "<secuencia> <n>/<total>" cuando el próximo paso viene de una secuencia', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([opp('a', { commitments: [stepOf(2)] })]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(board.open.CONTACT[0].nextStepTag).toBe('Presupuesto enviado 2/3');
  });

  it('null si el próximo paso es un compromiso común o no hay', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([opp('a', { commitments: due('2026-12-30') }), opp('b')]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(board.open.CONTACT.map((c) => c.nextStepTag)).toEqual([null, null]);
  });
});

describe('isRenewal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('es true con subscriptionId y false sin él', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([opp('a', { subscriptionId: 's1' }), opp('b')]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(Object.fromEntries(board.open.CONTACT.map((c) => [c.id, c.isRenewal]))).toEqual({ a: true, b: false });
  });
});

describe('getOpportunityBoard', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.crmOpportunity.findMany.mockResolvedValue([]);
  });

  it('una sola consulta; excluye leads rechazados/inactivos pero no clientes', async () => {
    await getOpportunityBoard('c1', TODAY);
    expect(db.crmOpportunity.findMany).toHaveBeenCalledTimes(1);
    const { where } = db.crmOpportunity.findMany.mock.calls[0][0];
    expect(where.companyId).toBe('c1');
    expect(where.AND).toEqual([
      {
        OR: [
          { contractorId: { not: null } },
          { lead: { isActive: true, status: { in: ['NEW', 'CONTACTED'] } } },
        ],
      },
    ]);
  });

  it('ordena las columnas con compareBoardCards y reparte por etapa', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([
      opp('Z-futura', { commitments: due('2026-12-30') }),
      opp('A-vencida', { commitments: due('2026-12-01') }),
      opp('M-hoy', { commitments: due(TODAY) }),
      opp('N-negociacion', { stage: 'NEGOTIATION', commitments: due('2026-12-30') }),
    ]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(board.open.CONTACT.map((c) => c.name)).toEqual(['A-vencida', 'M-hoy', 'Z-futura']);
    expect(board.open.NEGOTIATION.map((c) => c.name)).toEqual(['N-negociacion']);
    const [vencida, hoy] = board.open.CONTACT;
    expect(vencida).toMatchObject({ isOverdue: true, isToday: false, stalled: { kind: 'overdue' } });
    expect(hoy).toMatchObject({ isOverdue: false, isToday: true, nextStep: { dueDate: TODAY } });
  });

  it('las cerradas van por closedAt desc y la consulta limita a los últimos 30 días', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([
      opp('g1', { stage: 'WON', closedAt: new Date('2026-12-10T12:00:00Z') }),
      opp('g2', { stage: 'WON', closedAt: new Date('2026-12-15T12:00:00Z') }),
      opp('p1', { stage: 'LOST', closedAt: new Date('2026-12-12T12:00:00Z') }),
    ]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(board.won.map((c) => c.name)).toEqual(['g2', 'g1']);
    expect(board.lost.map((c) => c.name)).toEqual(['p1']);
    expect(board.won[0].closedAt).toBe('2026-12-15T12:00:00.000Z');
    expect(board.won[0].stalled).toBeNull();

    const { where } = db.crmOpportunity.findMany.mock.calls[0][0];
    const cutoff: Date = where.OR[1].closedAt.gte;
    expect(where.OR[0]).toEqual({ stage: { in: ['CONTACT', 'QUOTE_SENT', 'NEGOTIATION'] } });
    // hace 31 días queda afuera, hace 29 adentro
    expect(moment().subtract(31, 'days').isBefore(cutoff)).toBe(true);
    expect(moment().subtract(29, 'days').isAfter(cutoff)).toBe(true);
  });

  it('el monto sale como number y viene del presupuesto vigente', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([
      opp('con-presupuesto', {
        amount: { toString: () => '500.00' },
        stage: 'QUOTE_SENT',
        expectedCloseDate: new Date('2026-12-31T00:00:00Z'),
        quotes: [{ number: 'P-1', status: 'ACCEPTED', issueDate: new Date('2026-12-10'), total: { toString: () => '1234.50' }, currency: 'USD' }],
      }),
      opp('manual', { amount: { toString: () => '500.00' } }),
    ]);
    const board = await getOpportunityBoard('c1', TODAY);
    const [quoted] = board.open.QUOTE_SENT;
    expect(quoted.amount).toEqual({ amount: 1234.5, currency: 'USD' });
    expect(typeof quoted.amount?.amount).toBe('number');
    expect(quoted.acceptedQuote).toEqual({ number: 'P-1' });
    expect(quoted.expectedCloseDate).toBe('2026-12-31');
    expect(board.open.CONTACT[0].amount).toEqual({ amount: 500, currency: 'ARS' });
  });

  it('una oportunidad ganada o perdida no sugiere "marcar como ganada" aunque tenga un presupuesto aceptado', async () => {
    const accepted = [{ number: 'P-9', status: 'ACCEPTED', issueDate: new Date('2026-12-10'), total: { toString: () => '10' }, currency: 'ARS' }];
    db.crmOpportunity.findMany.mockResolvedValue([
      opp('ganada', { stage: 'WON', closedAt: new Date('2026-12-20T12:00:00Z'), quotes: accepted }),
      opp('perdida', { stage: 'LOST', closedAt: new Date('2026-12-20T12:00:00Z'), quotes: accepted }),
      opp('abierta', { stage: 'NEGOTIATION', quotes: accepted }),
    ]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(board.won[0].acceptedQuote).toBeNull();
    expect(board.lost[0].acceptedQuote).toBeNull();
    expect(board.open.NEGOTIATION[0].acceptedQuote).toEqual({ number: 'P-9' });
  });

  it('el target es client si tiene contractor', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([opp('x', { contractor: { id: 'k1', name: 'YPF' } })]);
    const board = await getOpportunityBoard('c1', TODAY);
    expect(board.open.CONTACT[0].target).toEqual({ kind: 'client', id: 'k1', name: 'YPF' });
  });
});
