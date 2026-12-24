import { beforeEach, describe, expect, it, vi } from 'vitest';

const autoStartSequence = vi.fn(async () => ({ runId: 'r1' }));
const stopSequenceRuns = vi.fn(async () => 0);

const db = {
  crmSubscription: { findMany: vi.fn(), updateMany: vi.fn() },
  crmOpportunity: { create: vi.fn(async () => ({ id: 'o1' })), findFirst: vi.fn() },
  crmActivity: { create: vi.fn() },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('./sequences.server', () => ({ autoStartSequence, stopSequenceRuns }));

const { ensureRenewalOpportunities, closeRenewal } = await import('./renewals.server');

const TODAY = '2026-12-24';
const sub = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  name: 'Mantenimiento',
  amount: 1000,
  currency: 'ARS',
  endDate: new Date('2027-01-13T00:00:00.000Z'),
  contractorId: 'k1',
  createdBy: 'u1',
  opportunities: [],
  ...over,
});

describe('ensureRenewalOpportunities', () => {
  beforeEach(() => vi.clearAllMocks());

  it('abono que vence en 20 días: crea la oportunidad, el evento y arranca la secuencia RENEWAL', async () => {
    db.crmSubscription.findMany.mockResolvedValue([sub()]);
    await expect(ensureRenewalOpportunities('c1', TODAY)).resolves.toBe(1);
    expect(db.crmOpportunity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: 'c1',
        contractorId: 'k1',
        name: 'Renovación — Mantenimiento 2027',
        stage: 'CONTACT',
        amount: 1000,
        currency: 'ARS',
        expectedCloseDate: new Date('2027-01-13T00:00:00.000Z'),
        subscriptionId: 's1',
        renewalOfEndDate: new Date('2027-01-13T00:00:00.000Z'),
      }),
      select: { id: true },
    });
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'OPPORTUNITY_CREATED', opportunityId: 'o1', contractorId: 'k1' }),
    });
    expect(autoStartSequence).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      trigger: 'RENEWAL',
      target: { contractorId: 'k1', opportunityId: 'o1', subscriptionId: 's1' },
      createdBy: 'u1',
      today: TODAY,
      renewalEndKey: '2027-01-13',
    });
  });

  it('la consulta limita el vencimiento a hoy + 30 días (a 31 días no entra)', async () => {
    db.crmSubscription.findMany.mockResolvedValue([]);
    await expect(ensureRenewalOpportunities('c1', TODAY)).resolves.toBe(0);
    expect(db.crmSubscription.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'c1', status: 'ACTIVE', endDate: { lte: new Date('2027-01-23T00:00:00.000Z') } },
      })
    );
    expect(db.crmOpportunity.create).not.toHaveBeenCalled();
  });

  it('segunda llamada: el abono ya tiene su oportunidad para ese vencimiento y no crea otra', async () => {
    db.crmSubscription.findMany.mockResolvedValue([
      sub({ opportunities: [{ renewalOfEndDate: new Date('2027-01-13T00:00:00.000Z') }] }),
    ]);
    await expect(ensureRenewalOpportunities('c1', TODAY)).resolves.toBe(0);
    expect(db.crmOpportunity.create).not.toHaveBeenCalled();
  });

  it('P2002 (carrera con otra llamada): devuelve 0 sin lanzar ni loguear error', async () => {
    db.crmSubscription.findMany.mockResolvedValue([sub()]);
    db.crmOpportunity.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(ensureRenewalOpportunities('c1', TODAY)).resolves.toBe(0);
    expect(autoStartSequence).not.toHaveBeenCalled();
  });

  it('un error inesperado se loguea, no lanza y no cuenta', async () => {
    db.crmSubscription.findMany.mockRejectedValue(new Error('db caída'));
    await expect(ensureRenewalOpportunities('c1', TODAY)).resolves.toBe(0);
  });
});

describe('closeRenewal', () => {
  const opportunity = (over: Record<string, unknown> = {}) => ({
    amount: 1500,
    currency: 'USD',
    renewalOfEndDate: new Date('2025-10-10T00:00:00.000Z'),
    quotes: [],
    subscription: {
      id: 's1',
      name: 'Mantenimiento',
      status: 'ACTIVE',
      endDate: new Date('2025-10-10T00:00:00.000Z'),
      contractorId: 'k1',
      amount: 1000,
      currency: 'ARS',
    },
    ...over,
  });
  const run = (stage: 'WON' | 'LOST') =>
    closeRenewal(db as never, { companyId: 'c1', opportunityId: 'o1', stage, createdBy: 'u1', today: TODAY });

  beforeEach(() => vi.clearAllMocks());

  it('sin abono no hace nada', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(opportunity({ subscription: null }));
    await run('WON');
    expect(db.crmSubscription.updateMany).not.toHaveBeenCalled();
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('un segundo WON de la misma oportunidad no vuelve a extender el abono', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(
      opportunity({
        renewalOfEndDate: new Date('2025-10-10T00:00:00.000Z'),
        subscription: {
          id: 's1', name: 'Mantenimiento', status: 'ACTIVE', contractorId: 'k1', amount: 1500, currency: 'USD',
          endDate: new Date('2027-10-10T00:00:00.000Z'),
        },
      })
    );
    await run('WON');
    expect(db.crmSubscription.updateMany).not.toHaveBeenCalled();
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });

  it('un LOST viejo (renovación de un período anterior) deja el abono vigente', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(
      opportunity({
        renewalOfEndDate: new Date('2025-10-10T00:00:00.000Z'),
        subscription: {
          id: 's1', name: 'Mantenimiento', status: 'ACTIVE', contractorId: 'k1', amount: 1500, currency: 'USD',
          endDate: new Date('2027-10-10T00:00:00.000Z'),
        },
      })
    );
    await run('LOST');
    expect(db.crmSubscription.updateMany).not.toHaveBeenCalled();
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('con el abono ya cerrado no cambia nada', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(
      opportunity({
        subscription: {
          id: 's1', name: 'Mantenimiento', status: 'CANCELLED', contractorId: 'k1', amount: 1000, currency: 'ARS',
          endDate: new Date('2025-10-10T00:00:00.000Z'),
        },
      })
    );
    await run('WON');
    expect(db.crmSubscription.updateMany).not.toHaveBeenCalled();
  });

  it('WON con vencimiento 2025-10-10 y hoy 2026-12-24: extiende hasta 2027-10-10 con el monto de la oportunidad', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(opportunity());
    await run('WON');
    expect(db.crmSubscription.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', companyId: 'c1' },
      data: {
        startDate: new Date('2025-10-10T00:00:00.000Z'),
        endDate: new Date('2027-10-10T00:00:00.000Z'),
        status: 'ACTIVE',
        amount: 1500,
        currency: 'USD',
      },
    });
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        systemEvent: 'SUBSCRIPTION_RENEWED',
        summary: 'Abono renovado: Mantenimiento hasta 10/10/2027',
        contractorId: 'k1',
      }),
    });
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      where: { subscriptionId: 's1' },
      reason: 'SUBSCRIPTION_CLOSED',
      createdBy: 'u1',
    });
  });

  it('WON sin monto en la oportunidad conserva el monto y la moneda del abono', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(opportunity({ amount: null }));
    await run('WON');
    const data = (db.crmSubscription.updateMany.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).not.toHaveProperty('amount');
    expect(data).not.toHaveProperty('currency');
  });

  it('WON con presupuesto vigente toma el monto del presupuesto', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(
      opportunity({
        quotes: [{ status: 'ACCEPTED', issueDate: new Date('2026-12-20T12:00:00Z'), total: 2000, currency: 'ARS' }],
      })
    );
    await run('WON');
    expect(db.crmSubscription.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amount: 2000, currency: 'ARS' }) })
    );
  });

  it('LOST: NOT_RENEWED, evento y detiene las secuencias', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(opportunity());
    await run('LOST');
    expect(db.crmSubscription.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', companyId: 'c1' },
      data: { status: 'NOT_RENEWED' },
    });
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'SUBSCRIPTION_NOT_RENEWED', summary: 'Abono no renovado: Mantenimiento' }),
    });
    expect(stopSequenceRuns).toHaveBeenCalledTimes(1);
  });
});
