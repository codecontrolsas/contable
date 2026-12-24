import { beforeEach, describe, expect, it, vi } from 'vitest';

const ensureRenewalOpportunities = vi.fn(async () => 0);
const stopSequenceRuns = vi.fn(async () => 0);
const autoStartSequence = vi.fn(async () => null);
const recordCrmEvent = vi.fn(async () => undefined);

const db = {
  contractor: { findFirst: vi.fn() },
  crmSubscription: {
    findFirst: vi.fn(),
    create: vi.fn(async () => ({ id: 's1' })),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  crmOpportunity: { count: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(async () => [] as { id: string; name?: string }[]) },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/followup/renewals.server', () => ({ ensureRenewalOpportunities }));
vi.mock('@/shared/lib/followup/sequences.server', () => ({ stopSequenceRuns, autoStartSequence }));
vi.mock('@/shared/lib/followup/events.server', () => ({ recordCrmEvent }));

const { createSubscription, updateSubscription, reactivateSubscription, cancelSubscription, deleteSubscription } = await import('./actions.server');

const input = {
  name: 'Mantenimiento',
  amount: 1000,
  currency: 'ARS' as const,
  startDate: '2026-01-13',
  endDate: '2027-01-13',
};
const existing = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  name: 'Mantenimiento',
  status: 'ACTIVE',
  endDate: new Date('2027-01-13T00:00:00.000Z'),
  contractorId: 'k1',
  ...over,
});

describe('createSubscription', () => {
  beforeEach(() => vi.clearAllMocks());

  it('crea el abono y revisa las renovaciones al final', async () => {
    db.contractor.findFirst.mockResolvedValue({ id: 'k1' });
    await expect(createSubscription('k1', input)).resolves.toEqual({ ok: true, data: { id: 's1' } });
    expect(db.crmSubscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ companyId: 'c1', contractorId: 'k1', createdBy: 'u1', endDate: new Date('2027-01-13T00:00:00.000Z') }),
      })
    );
    expect(ensureRenewalOpportunities).toHaveBeenCalledWith('c1');
  });

  it('con vencimiento igual o anterior al inicio falla por validación', async () => {
    const result = await createSubscription('k1', { ...input, endDate: '2026-01-13' });
    expect(result.ok).toBe(false);
    expect(db.crmSubscription.create).not.toHaveBeenCalled();
  });
});

describe('updateSubscription', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cambiar el vencimiento mueve la renovación abierta (no crea otra)', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    const result = await updateSubscription('s1', { ...input, endDate: '2027-02-13' });
    expect(result.ok).toBe(true);
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', subscriptionId: 's1', stage: { notIn: ['WON', 'LOST'] } },
      data: {
        renewalOfEndDate: new Date('2027-02-13T00:00:00.000Z'),
        expectedCloseDate: new Date('2027-02-13T00:00:00.000Z'),
      },
    });
    expect(ensureRenewalOpportunities).toHaveBeenCalledWith('c1');
  });

  it('sin cambio de vencimiento no toca la oportunidad', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    await updateSubscription('s1', { ...input, amount: 2000 });
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
  });

  it('editar las notas de un abono CANCELLED lo mantiene CANCELLED, sin lógica de renovación', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing({ status: 'CANCELLED' }));
    const result = await updateSubscription('s1', { ...input, endDate: '2028-01-13', notes: 'nota' });
    expect(result.ok).toBe(true);
    const data = (db.crmSubscription.updateMany.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).not.toHaveProperty('status');
    expect(data.notes).toBe('nota');
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
    expect(ensureRenewalOpportunities).not.toHaveBeenCalled();
  });

  it('un vencimiento ya usado por otra renovación (P2002) da un error de usuario', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    db.crmOpportunity.updateMany.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(updateSubscription('s1', { ...input, endDate: '2027-02-13' })).resolves.toEqual({
      ok: false,
      error: 'Ya hubo una renovación para ese vencimiento',
    });
  });
});

describe('reactivateSubscription', () => {
  beforeEach(() => vi.clearAllMocks());

  it('con la misma fecha da el error exacto', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing({ status: 'NOT_RENEWED' }));
    await expect(reactivateSubscription('s1', '2027-01-13')).resolves.toEqual({
      ok: false,
      error: 'Para reactivar el abono indicá un vencimiento posterior',
    });
    expect(db.crmSubscription.updateMany).not.toHaveBeenCalled();
  });

  it('con un vencimiento posterior lo deja ACTIVE, arranca en el vencimiento anterior y revisa renovaciones', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing({ status: 'CANCELLED' }));
    const result = await reactivateSubscription('s1', '2028-01-13');
    expect(result.ok).toBe(true);
    expect(db.crmSubscription.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', companyId: 'c1' },
      data: {
        status: 'ACTIVE',
        startDate: new Date('2027-01-13T00:00:00.000Z'),
        endDate: new Date('2028-01-13T00:00:00.000Z'),
      },
    });
    expect(ensureRenewalOpportunities).toHaveBeenCalledWith('c1');
  });

  it('con una renovación abierta la mueve al nuevo vencimiento y no crea otra', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing({ status: 'CANCELLED' }));
    await reactivateSubscription('s1', '2028-01-13');
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', subscriptionId: 's1', stage: { notIn: ['WON', 'LOST'] } },
      data: {
        renewalOfEndDate: new Date('2028-01-13T00:00:00.000Z'),
        expectedCloseDate: new Date('2028-01-13T00:00:00.000Z'),
      },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('con una renovación abierta arranca su secuencia de renovación en la misma transacción', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing({ status: 'NOT_RENEWED' }));
    db.crmOpportunity.findMany.mockResolvedValueOnce([{ id: 'o1' }]);
    await reactivateSubscription('s1', '2028-01-13');
    expect(autoStartSequence).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      trigger: 'RENEWAL',
      target: { contractorId: 'k1', opportunityId: 'o1', subscriptionId: 's1' },
      renewalEndKey: '2028-01-13',
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      createdBy: 'u1',
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('sin renovación abierta no arranca nada (ensureRenewalOpportunities crea una con su arranque)', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing({ status: 'CANCELLED' }));
    await reactivateSubscription('s1', '2028-01-13');
    expect(autoStartSequence).not.toHaveBeenCalled();
    expect(ensureRenewalOpportunities).toHaveBeenCalledWith('c1');
  });

  it('un abono vigente no se reactiva', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    const result = await reactivateSubscription('s1', '2028-01-13');
    expect(result.ok).toBe(false);
    expect(db.crmSubscription.updateMany).not.toHaveBeenCalled();
  });
});

describe('cancelSubscription (renovación abierta)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cierra la renovación abierta como perdida (Otro) con su evento, en la transacción', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    db.crmOpportunity.findMany.mockResolvedValueOnce([{ id: 'o1', name: 'Renovación — Mantenimiento 2027' }]);
    await cancelSubscription('s1');
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', companyId: 'c1', stage: { notIn: ['WON', 'LOST'] } },
      data: expect.objectContaining({ stage: 'LOST', lossReason: 'OTHER' }),
    });
    expect(recordCrmEvent).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        opportunityId: 'o1',
        event: 'OPPORTUNITY_LOST',
        summary: 'Oportunidad perdida: Renovación — Mantenimiento 2027 (Otro)',
      })
    );
  });

  it('sin renovación abierta no toca oportunidades', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    await cancelSubscription('s1');
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
  });
});

describe('cancelSubscription', () => {
  beforeEach(() => vi.clearAllMocks());

  it('deja CANCELLED y detiene las secuencias del abono', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    const result = await cancelSubscription('s1');
    expect(result.ok).toBe(true);
    expect(db.crmSubscription.updateMany).toHaveBeenCalledWith({ where: { id: 's1', companyId: 'c1' }, data: { status: 'CANCELLED' } });
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      where: { subscriptionId: 's1' },
      reason: 'SUBSCRIPTION_CLOSED',
      createdBy: 'u1',
    });
  });
});

describe('deleteSubscription', () => {
  beforeEach(() => vi.clearAllMocks());

  it('con renovaciones da el error exacto y no borra', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    db.crmOpportunity.count.mockResolvedValue(1);
    await expect(deleteSubscription('s1')).resolves.toEqual({ ok: false, error: 'El abono tiene renovaciones: dalo de baja' });
    expect(db.crmSubscription.deleteMany).not.toHaveBeenCalled();
  });

  it('sin renovaciones lo elimina', async () => {
    db.crmSubscription.findFirst.mockResolvedValue(existing());
    db.crmOpportunity.count.mockResolvedValue(0);
    const result = await deleteSubscription('s1');
    expect(result.ok).toBe(true);
    expect(db.crmSubscription.deleteMany).toHaveBeenCalledWith({ where: { id: 's1', companyId: 'c1' } });
  });
});
