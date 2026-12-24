import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  crmActivity: { findMany: vi.fn() },
  crmEmail: { findMany: vi.fn() },
  crmCommitment: { findMany: vi.fn() },
  quote: { findMany: vi.fn() },
  crmOpportunity: { findMany: vi.fn() },
  lead: { findMany: vi.fn() },
  crmSubscription: { findMany: vi.fn() },
};

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/followup/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/followup/dates')>()),
  todayKey: vi.fn((d?: Date) => (d ? new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10) : '2026-12-20')),
}));
const { checkPermission } = await import('@/shared/lib/permissions');
const { getCrmReport, getIndicatorDetail } = await import('./queries.server');

const d = (iso: string) => new Date(iso);
const lead = { id: 'l1', name: 'Lead Uno' };
const owner = { lead, contractor: null };

function reset() {
  vi.resetAllMocks();
  for (const model of Object.values(db)) model.findMany.mockResolvedValue([]);
}

const report = (indicators: Parameters<typeof getCrmReport>[0]['indicators'], preset: 'this_month' | 'last_month' = 'this_month') =>
  getCrmReport({ preset, indicators });

describe('getCrmReport', () => {
  beforeEach(reset);

  it('exige commercial.crm-reports / view', async () => {
    await report(['calls']);
    expect(checkPermission).toHaveBeenCalledWith('commercial.crm-reports', 'view', expect.anything());
  });

  it('devuelve el período, el anterior y calcula solo lo pedido', async () => {
    const result = await report(['emails_sent']);
    expect(result.period).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(result.previous).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(db.crmEmail.findMany).toHaveBeenCalledTimes(1);
    expect(db.crmActivity.findMany).not.toHaveBeenCalled();
    expect(db.quote.findMany).not.toHaveBeenCalled();
    expect(db.crmOpportunity.findMany).not.toHaveBeenCalled();
    expect(db.lead.findMany).not.toHaveBeenCalled();
  });

  it('un mail enviado el 2027-01-01T01:30Z cuenta en diciembre (día argentino)', async () => {
    db.crmEmail.findMany.mockResolvedValue([
      { id: 'e1', subject: 'Hola', sentAt: d('2027-01-01T01:30:00Z'), ...owner },
      { id: 'e2', subject: 'Enero', sentAt: d('2027-01-01T04:00:00Z'), ...owner },
    ]);
    const result = await report(['emails_sent']);
    expect(result.values[0].count).toBe(1);
    expect(result.values[0].previous?.count).toBe(0);
    const upper = db.crmEmail.findMany.mock.calls[0][0].where.sentAt;
    expect(upper.gte.toISOString()).toBe('2026-10-31T00:00:00.000Z');
    expect(upper.lt.toISOString()).toBe('2027-01-02T00:00:00.000Z');
  });

  it('calcula el período anterior sobre noviembre', async () => {
    db.crmEmail.findMany.mockResolvedValue([
      { id: 'e1', subject: 'Nov', sentAt: d('2026-11-15T15:00:00Z'), ...owner },
      { id: 'e2', subject: 'Nov 2', sentAt: d('2026-11-30T15:00:00Z'), ...owner },
      { id: 'e3', subject: 'Dic', sentAt: d('2026-12-02T15:00:00Z'), ...owner },
    ]);
    const [value] = (await report(['emails_sent'])).values;
    expect(value.count).toBe(1);
    expect(value.previous?.count).toBe(2);
  });

  it('un presupuesto enviado dos veces en el período cuenta 1', async () => {
    db.crmActivity.findMany.mockResolvedValue([
      { id: 'a1', occurredAt: d('2026-12-02T15:00:00Z'), quoteId: 'q1', quote: { number: 'P-1' }, ...owner },
      { id: 'a2', occurredAt: d('2026-12-09T15:00:00Z'), quoteId: 'q1', quote: { number: 'P-1' }, ...owner },
      { id: 'a3', occurredAt: d('2026-12-10T15:00:00Z'), quoteId: 'q2', quote: { number: 'P-2' }, ...owner },
    ]);
    const [value] = (await report(['quotes_sent'])).values;
    expect(value.count).toBe(2);
  });

  it('dos ganadas, una en ARS y otra en USD, dan dos entradas de dinero', async () => {
    const closed = (id: string, amount: string, currency: 'ARS' | 'USD') => ({
      id, name: id, stage: 'WON', amount, currency, lossReason: null, subscriptionId: null, quotes: [],
      createdAt: d('2026-12-01T15:00:00Z'), closedAt: d('2026-12-10T15:00:00Z'), ...owner,
    });
    db.crmOpportunity.findMany.mockResolvedValue([closed('o1', '1000', 'ARS'), closed('o2', '50', 'USD')]);
    const [value] = (await report(['won_amount'])).values;
    expect(value.money).toEqual([
      { currency: 'ARS', amount: 1000 },
      { currency: 'USD', amount: 50 },
    ]);
  });

  describe('monto ganado usa el monto que muestra el tablero', () => {
    const won = (id: string, over: object) => ({
      id, name: id, stage: 'WON', amount: null, currency: 'ARS', lossReason: null, subscriptionId: null, quotes: [],
      createdAt: d('2026-12-01T15:00:00Z'), closedAt: d('2026-12-10T15:00:00Z'), ...owner, ...over,
    });
    const quote = (status: string, total: string, currency = 'ARS', issueDate = '2026-12-05T00:00:00Z') => ({
      status, total, currency, issueDate: d(issueDate),
    });

    it('sin monto manual y con presupuesto aceptado suma el total del presupuesto', async () => {
      db.crmOpportunity.findMany.mockResolvedValue([won('o1', { quotes: [quote('ACCEPTED', '492387.72')] })]);
      const [value] = (await report(['won_amount'])).values;
      expect(value.money).toEqual([{ currency: 'ARS', amount: 492387.72 }]);
    });

    it('con monto manual en USD y sin presupuesto suma una entrada USD', async () => {
      db.crmOpportunity.findMany.mockResolvedValue([won('o1', { amount: '300', currency: 'USD' })]);
      const [value] = (await report(['won_amount'])).values;
      expect(value.money).toEqual([{ currency: 'USD', amount: 300 }]);
    });

    it('un presupuesto REJECTED se ignora y queda el monto manual', async () => {
      db.crmOpportunity.findMany.mockResolvedValue([won('o1', { amount: '100', quotes: [quote('REJECTED', '999')] })]);
      const [value] = (await report(['won_amount'])).values;
      expect(value.money).toEqual([{ currency: 'ARS', amount: 100 }]);
    });

    it('sin ninguno de los dos no suma, pero aparece en el detalle con —', async () => {
      db.crmOpportunity.findMany.mockResolvedValue([won('o1', {}), won('o2', { quotes: [quote('ACCEPTED', '50', 'USD')] })]);
      const [value] = (await report(['won_amount'])).values;
      expect(value.money).toEqual([{ currency: 'USD', amount: 50 }]);
      const detail = await getIndicatorDetail('won_amount', { preset: 'this_month' });
      expect(detail.rows.map((r) => r.value?.replace(/\s/g, ' '))).toEqual([expect.stringContaining('50'), '—']);
    });
  });

  it('tasa de cierre sin cerradas es null', async () => {
    const [value] = (await report(['close_rate'])).values;
    expect(value.percent).toBeNull();
  });

  it('tasa de cierre: ganadas / (ganadas + perdidas)', async () => {
    const closed = (id: string, stage: 'WON' | 'LOST') => ({
      id, name: id, stage, amount: null, currency: 'ARS', lossReason: null, subscriptionId: null, quotes: [],
      createdAt: d('2026-12-01T15:00:00Z'), closedAt: d('2026-12-10T15:00:00Z'), ...owner,
    });
    db.crmOpportunity.findMany.mockResolvedValue([closed('a', 'WON'), closed('b', 'LOST'), closed('c', 'LOST'), closed('d', 'LOST')]);
    const [value] = (await report(['close_rate'])).values;
    expect(value.percent).toBe(25);
  });

  describe('indicadores de eficiencia y motivos', () => {
    const closedOpp = (id: string, stage: string, over: object = {}) => ({
      id, name: id, stage, amount: null, currency: 'ARS', lossReason: null, subscriptionId: null, quotes: [],
      createdAt: d('2026-12-01T15:00:00Z'), closedAt: d('2026-12-10T15:00:00Z'), ...owner, ...over,
    });

    it('acciones por conversión: promedio de acciones de venta del lead hasta que se convirtió', async () => {
      db.lead.findMany.mockResolvedValue([
        { id: 'l1', name: 'Lead Uno', convertedAt: d('2026-12-10T15:00:00Z'), convertedToClientId: 'k1' },
      ]);
      const act = (id: string, occurredAt: string) => ({
        id, type: 'CALL', occurredAt: d(occurredAt), quoteId: null, opportunityId: null, leadId: 'l1',
      });
      db.crmActivity.findMany.mockResolvedValue([act('1', '2026-12-03T15:00:00Z'), act('2', '2026-12-05T15:00:00Z')]);
      db.crmEmail.findMany.mockResolvedValue([{ sentAt: d('2026-12-06T15:00:00Z'), opportunityId: null, leadId: 'l1' }]);
      const [value] = (await report(['actions_per_conversion'])).values;
      expect(value.average).toBe(3);
    });

    it('días para ganar: promedio de días entre la creación y el cierre de las ganadas', async () => {
      db.crmOpportunity.findMany.mockResolvedValue([
        closedOpp('o1', 'WON'),
        closedOpp('o2', 'WON', { createdAt: d('2026-12-05T15:00:00Z'), closedAt: d('2026-12-07T15:00:00Z') }),
        closedOpp('o3', 'LOST', { lossReason: 'PRICE' }),
      ]);
      const [value] = (await report(['days_to_win'])).values;
      // o1: 9 días, o2: 2 días (la perdida no cuenta)
      expect(value.average).toBe(5.5);
    });

    it('motivos de pérdida: cuenta por motivo, mayor primero, y "Sin motivo" cuando falta', async () => {
      db.crmOpportunity.findMany.mockResolvedValue([
        closedOpp('o1', 'LOST', { lossReason: 'PRICE' }),
        closedOpp('o2', 'LOST', { lossReason: 'PRICE' }),
        closedOpp('o3', 'LOST', { lossReason: 'COMPETITOR' }),
        closedOpp('o4', 'LOST'),
        closedOpp('o5', 'WON'),
      ]);
      const [value] = (await report(['loss_reasons'])).values;
      expect(value.breakdown).toEqual([
        { label: 'Precio', count: 2 },
        { label: 'Competencia', count: 1 },
        { label: 'Sin motivo', count: 1 },
      ]);
    });
  });

  it('acciones por negocio ganado: promedio sobre lo vinculado a cada oportunidad', async () => {
    const won = (id: string) => ({
      id, name: id, stage: 'WON', amount: null, currency: 'ARS', lossReason: null, subscriptionId: null, quotes: [],
      createdAt: d('2026-12-01T15:00:00Z'), closedAt: d('2026-12-20T15:00:00Z'), ...owner,
    });
    db.crmOpportunity.findMany.mockResolvedValue([won('o1'), won('o2')]);
    const at = d('2026-12-05T15:00:00Z');
    const act = (id: string, type: string, opportunityId: string) => ({
      id, type, occurredAt: at, quoteId: null, opportunityId, leadId: null,
    });
    db.crmActivity.findMany.mockResolvedValue([
      act('1', 'CALL', 'o1'), act('2', 'CALL', 'o1'),
      { ...act('3', 'SYSTEM', 'o1'), quoteId: 'q1' },
      act('4', 'CALL', 'o2'), act('5', 'CALL', 'o2'), act('6', 'CALL', 'o2'), act('7', 'CALL', 'o2'), act('8', 'NOTE', 'o2'),
    ]);
    db.crmEmail.findMany.mockResolvedValue([{ sentAt: at, opportunityId: 'o1', leadId: null }]);
    const [value] = (await report(['actions_per_won'])).values;
    // o1: 2 llamadas + 1 mail + 1 presupuesto enviado = 4; o2: 4 llamadas (la nota no cuenta) = 4
    expect(value.average).toBe(4);
    expect(db.crmActivity.findMany).toHaveBeenCalledTimes(1);
    expect(db.crmEmail.findMany).toHaveBeenCalledTimes(1);
  });

  describe('foto de hoy', () => {
    const lax = (over: object) => ({ id: 'l1', name: 'Lead', status: 'NEW', crmActivities: [], crmEmails: [], crmCommitments: [], ...over });

    it('un lead sin acción en 15 días y sin próximo paso cuenta en leads_unattended', async () => {
      db.lead.findMany.mockResolvedValue([
        lax({ crmActivities: [{ occurredAt: d('2026-12-05T15:00:00Z') }] }),
      ]);
      const result = await report(['leads_unattended']);
      expect(result.values[0].count).toBe(1);
      expect(result.values[0].previous).toBeNull();
    });

    it('un lead con compromiso para mañana no cuenta', async () => {
      db.lead.findMany.mockResolvedValue([
        lax({ crmCommitments: [{ status: 'PENDING', party: 'US', dueDate: d('2026-12-21T00:00:00Z'), completedAt: null }] }),
      ]);
      expect((await report(['leads_unattended'])).values[0].count).toBe(0);
    });

    it('un lead con una acción en los últimos 14 días no cuenta', async () => {
      db.lead.findMany.mockResolvedValue([
        lax({ crmActivities: [{ occurredAt: d('2026-12-10T15:00:00Z') }] }),
      ]);
      expect((await report(['leads_unattended'])).values[0].count).toBe(0);
    });

    it('un lead REJECTED no cuenta: la consulta solo trae leads activos en estado de seguimiento', async () => {
      await report(['leads_unattended']);
      const where = db.lead.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({ companyId: 'c1', isActive: true, status: { in: ['NEW', 'CONTACTED'] } });
    });
  });

  describe('validación del pedido', () => {
    beforeEach(reset);

    it.each([
      ['preset desconocido', { preset: 'next_decade', indicators: ['calls'] }],
      ['rango sin fechas', { preset: 'range', indicators: ['calls'] }],
      ['fecha mal formada', { preset: 'range', range: { from: '2026-1-01', to: '2026-12-31' }, indicators: ['calls'] }],
      ['fecha inexistente', { preset: 'range', range: { from: '2026-02-30', to: '2026-12-31' }, indicators: ['calls'] }],
      ['rango de más de 3 años', { preset: 'range', range: { from: '2020-01-01', to: '2026-12-31' }, indicators: ['calls'] }],
      ['desde posterior a hasta', { preset: 'range', range: { from: '2026-12-31', to: '2026-12-01' }, indicators: ['calls'] }],
    ])('%s → Período inválido, sin consultar la base', async (_name, req) => {
      await expect(getCrmReport(req as never)).rejects.toThrow('Período inválido');
      for (const model of Object.values(db)) expect(model.findMany).not.toHaveBeenCalled();
    });

    it('un indicador desconocido → Indicador inválido', async () => {
      await expect(getCrmReport({ preset: 'this_month', indicators: ['nope'] } as never)).rejects.toThrow('Indicador inválido');
      await expect(getIndicatorDetail('nope' as never, { preset: 'this_month' })).rejects.toThrow('Indicador inválido');
    });

    it('un rango válido compara con los mismos días inmediatamente antes', async () => {
      const result = await getCrmReport({ preset: 'range', range: { from: '2026-12-10', to: '2026-12-19' }, indicators: ['calls'] });
      expect(result.period).toEqual({ from: '2026-12-10', to: '2026-12-19' });
      expect(result.previous).toEqual({ from: '2026-11-30', to: '2026-12-09' });
    });
  });
});

describe('getIndicatorDetail', () => {
  beforeEach(reset);

  it('lista los registros y arma la tendencia de 6 meses con una consulta por fuente', async () => {
    db.crmEmail.findMany.mockResolvedValue([
      { id: 'e1', subject: 'Dic', sentAt: d('2026-12-02T15:00:00Z'), ...owner },
      { id: 'e2', subject: 'Oct', sentAt: d('2026-10-02T15:00:00Z'), ...owner },
      { id: 'e3', subject: 'Oct 2', sentAt: d('2026-10-20T15:00:00Z'), ...owner },
    ]);
    const detail = await getIndicatorDetail('emails_sent', { preset: 'this_month' });
    expect(detail.rows).toHaveLength(1);
    expect(detail.rows[0]).toMatchObject({ label: 'Dic', sublabel: 'Lead Uno', href: '/dashboard/company/commercial/leads/l1' });
    expect(detail.trend?.map((t) => t.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(detail.trend?.map((t) => t.count)).toEqual([0, 0, 0, 2, 0, 1]);
    expect(db.crmEmail.findMany).toHaveBeenCalledTimes(1);
  });

  it('en monto ganado la tendencia cuenta oportunidades y las filas enlazan al panel', async () => {
    db.crmOpportunity.findMany.mockResolvedValue([
      { id: 'o1', name: 'Negocio', stage: 'WON', amount: '1000', currency: 'ARS', lossReason: null, subscriptionId: null, quotes: [],
        createdAt: d('2026-12-01T15:00:00Z'), closedAt: d('2026-12-10T15:00:00Z'), ...owner },
    ]);
    const detail = await getIndicatorDetail('won_amount', { preset: 'this_month' });
    expect(detail.rows[0].href).toBe('/dashboard/company/commercial/opportunities?open=o1');
    expect(detail.trend?.[5].count).toBe(1);
  });

  it('un indicador de foto de hoy no tiene tendencia', async () => {
    const detail = await getIndicatorDetail('leads_unattended', { preset: 'this_month' });
    expect(detail.trend).toBeNull();
  });

  describe('presupuestos sin respuesta', () => {
    const sentQuote = {
      id: 'q1', number: 'P-0001', status: 'SENT', total: '100', currency: 'ARS', issueDate: d('2026-12-01T15:00:00Z'),
      expirationDate: null, crmActivities: [{ occurredAt: d('2026-12-01T15:00:00Z') }], ...owner,
    };

    it('con permiso de ver presupuestos lista los presupuestos', async () => {
      vi.mocked(checkPermission).mockResolvedValue({ allowed: true });
      db.quote.findMany.mockResolvedValue([sentQuote]);
      const detail = await getIndicatorDetail('quotes_no_reply', { preset: 'this_month' });
      expect(detail.rows).toHaveLength(1);
      expect(detail.rows[0].label).toBe('Presupuesto P-0001');
    });

    it('sin permiso de ver presupuestos no lista filas, pero el conteo del indicador se mantiene', async () => {
      vi.mocked(checkPermission).mockImplementation(async (module: string) => ({ allowed: module !== 'commercial.quotes' }));
      db.quote.findMany.mockResolvedValue([sentQuote]);
      const detail = await getIndicatorDetail('quotes_no_reply', { preset: 'this_month' });
      expect(detail.rows).toEqual([]);
      expect(checkPermission).toHaveBeenCalledWith('commercial.quotes', 'view');
      const [value] = (await report(['quotes_no_reply'])).values;
      expect(value.count).toBe(1);
    });
  });

  it('rechaza un período inválido', async () => {
    await expect(getIndicatorDetail('calls', { preset: 'range' })).rejects.toThrow('Período inválido');
  });
});
