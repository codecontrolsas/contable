import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  contact: { findFirst: vi.fn(async () => ({ id: 'ct1' })) },
  quote: { findFirst: vi.fn(async () => ({ id: 'q1' })) },
  crmOpportunity: { findFirst: vi.fn() },
  lead: { findFirst: vi.fn() },
  contractor: { findFirst: vi.fn() },
  crmActivity: { create: vi.fn(async () => ({ id: 'a1' })), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
  crmCommitment: { create: vi.fn(async () => ({ id: 'cm1' })), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  crmEmail: { create: vi.fn(async () => ({ id: 'e1' })), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
const { createActivity, deleteActivity, updateActivity } = await import('./activity-actions.server');

const OPP = '5b0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e';
const base = { type: 'CALL' as const, occurredAt: '2026-12-23T15:00:00.000Z', summary: 'Llamada inicial' };

describe('createActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sobre un lead convertido escribe también el contractorId', async () => {
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: 'k1' });
    await createActivity({ kind: 'lead', id: 'l1' }, base);
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ leadId: 'l1', contractorId: 'k1', companyId: 'c1', createdBy: 'u1' }),
      select: { id: true },
    });
  });

  it('con commitment crea la actividad y el compromiso vinculados', async () => {
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: null });
    await createActivity(
      { kind: 'lead', id: 'l1' },
      { ...base, commitment: { description: 'Enviar presupuesto', party: 'US', dueDate: '2026-12-30' } }
    );
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.crmCommitment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        activityId: 'a1',
        leadId: 'l1',
        party: 'US',
        dueDate: new Date('2026-12-30T00:00:00.000Z'),
      }),
    });
  });

  it('con opportunityId de otro lead rechaza con el mensaje exacto y no crea nada', async () => {
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: null });
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l2', contractorId: null });
    await expect(createActivity({ kind: 'lead', id: 'l1' }, { ...base, opportunityId: OPP })).resolves.toEqual({
      ok: false,
      error: 'La oportunidad no es de esta empresa',
    });
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });

  it('con opportunityId y commitment, ambos quedan vinculados a la oportunidad', async () => {
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: null });
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l1', contractorId: null });
    await createActivity(
      { kind: 'lead', id: 'l1' },
      { ...base, opportunityId: OPP, commitment: { description: 'Enviar presupuesto', party: 'US', dueDate: '2026-12-30' } }
    );
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ opportunityId: OPP }),
      select: { id: true },
    });
    expect(db.crmCommitment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ opportunityId: OPP }) });
  });

  it('rechaza el tipo SYSTEM', async () => {
    await expect(createActivity({ kind: 'lead', id: 'l1' }, { ...base, type: 'SYSTEM' as never })).resolves.toMatchObject({ ok: false });
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });
});

describe('deleteActivity', () => {
  it('sobre una SYSTEM lanza el error exacto y no borra', async () => {
    db.crmActivity.findFirst.mockResolvedValue({ id: 'a1', type: 'SYSTEM', leadId: 'l1', contractorId: null });
    await expect(deleteActivity('a1')).resolves.toEqual({ ok: false, error: 'Los eventos automáticos no se pueden modificar' });
    expect(db.crmActivity.delete).not.toHaveBeenCalled();
  });
});

describe('updateActivity: oportunidad', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmActivity.findFirst.mockResolvedValue({ id: 'a1', type: 'CALL', leadId: 'l1', contractorId: null });
  });

  it('sin opportunityId no toca la columna', async () => {
    await updateActivity('a1', base);
    const { data } = (db.crmActivity.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(data).not.toHaveProperty('opportunityId');
    expect(db.crmOpportunity.findFirst).not.toHaveBeenCalled();
  });

  it("con '' la desvincula", async () => {
    await updateActivity('a1', { ...base, opportunityId: '' });
    expect(db.crmActivity.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ opportunityId: null }) }));
  });

  it('con una oportunidad de otro lead rechaza y no escribe', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l2', contractorId: null });
    await expect(updateActivity('a1', { ...base, opportunityId: OPP })).resolves.toEqual({ ok: false, error: 'La oportunidad no es de esta empresa' });
    expect(db.crmActivity.update).not.toHaveBeenCalled();
  });
});
