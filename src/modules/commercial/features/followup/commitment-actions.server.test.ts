import { beforeEach, describe, expect, it, vi } from 'vitest';

const autoStartSequence = vi.fn(async () => null);
const stopSequenceRuns = vi.fn(async () => 0);
const advanceSequenceOnCommitmentDone = vi.fn(async (): Promise<{ nextDueKey: string; action: string } | null> => null);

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
vi.mock('@/shared/lib/followup/sequences.server', () => ({ autoStartSequence, stopSequenceRuns, advanceSequenceOnCommitmentDone }));
const { completeCommitment, postponeCommitment, cancelCommitment, updateCommitment } = await import('./commitment-actions.server');

describe('completeCommitment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('completa y registra COMMITMENT_DONE una sola vez aunque se llame dos veces', async () => {
    const pending = { id: 'cm1', description: 'Mandar presupuesto', status: 'PENDING', leadId: 'l1', contractorId: null };
    db.crmCommitment.findFirst.mockResolvedValueOnce(pending).mockResolvedValueOnce({ ...pending, status: 'DONE' });
    db.crmCommitment.updateMany.mockResolvedValue({ count: 1 });

    await completeCommitment('cm1');
    await completeCommitment('cm1');

    expect(db.crmCommitment.updateMany).toHaveBeenCalledTimes(1);
    expect(db.crmActivity.create).toHaveBeenCalledTimes(1);
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'COMMITMENT_DONE', summary: 'Cumplido: Mandar presupuesto' }),
    });
  });

  it('si otra llamada lo completó en el medio (count 0) no registra otro evento', async () => {
    db.crmCommitment.findFirst.mockResolvedValue({ id: 'cm1', description: 'x', status: 'PENDING', leadId: 'l1', contractorId: null });
    db.crmCommitment.updateMany.mockResolvedValue({ count: 0 });
    await completeCommitment('cm1');
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });
});

describe('completeCommitment: secuencias', () => {
  const step = { id: 'cm1', description: 'Llamar: x', status: 'PENDING', leadId: 'l1', contractorId: null, sequenceRunId: 'r1', sequenceStep: 1 };
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmCommitment.findFirst.mockResolvedValue(step);
    db.crmCommitment.updateMany.mockResolvedValue({ count: 1 });
  });

  it('devuelve el próximo paso cuando la secuencia avanza, en la misma transacción', async () => {
    advanceSequenceOnCommitmentDone.mockResolvedValueOnce({ nextDueKey: '2026-12-28', action: 'WHATSAPP' });
    await expect(completeCommitment('cm1')).resolves.toEqual({
      ok: true,
      data: { nextStep: { dueDate: '2026-12-28', action: 'WHATSAPP' } },
    });
    expect(advanceSequenceOnCommitmentDone).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ companyId: 'c1', commitmentId: 'cm1', createdBy: 'u1', completedKey: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
    );
  });

  it('sin secuencia (o al terminarla) nextStep es null', async () => {
    await expect(completeCommitment('cm1')).resolves.toEqual({ ok: true, data: { nextStep: null } });
  });

  it('si otra llamada lo completó (count 0) no avanza la secuencia', async () => {
    db.crmCommitment.updateMany.mockResolvedValue({ count: 0 });
    await completeCommitment('cm1');
    expect(advanceSequenceOnCommitmentDone).not.toHaveBeenCalled();
  });
});

describe('cancelCommitment: secuencias', () => {
  const step = { id: 'cm1', description: 'x', status: 'PENDING', leadId: 'l1', contractorId: null, sequenceRunId: 'r1', sequenceStep: 2 };
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmCommitment.updateMany.mockResolvedValue({ count: 1 });
  });

  it('cancelar el paso actual de un run ACTIVE detiene el run con MANUAL en la misma transacción', async () => {
    db.crmCommitment.findFirst.mockResolvedValue({ ...step, sequenceRun: { status: 'ACTIVE', currentStep: 2 } });
    await cancelCommitment('cm1');
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, { companyId: 'c1', where: { runId: 'r1' }, reason: 'MANUAL', createdBy: 'u1' });
  });

  it('un compromiso sin secuencia o de un run ya cerrado no detiene nada', async () => {
    db.crmCommitment.findFirst.mockResolvedValue({ ...step, sequenceRunId: null, sequenceStep: null, sequenceRun: null });
    await cancelCommitment('cm1');
    db.crmCommitment.findFirst.mockResolvedValue({ ...step, sequenceRun: { status: 'STOPPED', currentStep: 2 } });
    await cancelCommitment('cm1');
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });
});

describe('postponeCommitment y cancelCommitment solo actúan sobre pendientes', () => {
  const owned = { id: 'cm1', description: 'x', status: 'PENDING', leadId: 'l1', contractorId: null };

  beforeEach(() => {
    vi.clearAllMocks();
    db.crmCommitment.findFirst.mockResolvedValue(owned);
  });

  it('postponeCommitment cambia la fecha con un update condicionado a PENDING', async () => {
    db.crmCommitment.updateMany.mockResolvedValue({ count: 1 });
    await expect(postponeCommitment('cm1', '2026-12-30')).resolves.toEqual({ ok: true, data: undefined });
    expect(db.crmCommitment.updateMany).toHaveBeenCalledWith({
      where: { id: 'cm1', companyId: 'c1', status: 'PENDING' },
      data: { dueDate: expect.any(Date) },
    });
  });

  it('postponeCommitment sobre uno que ya no está pendiente devuelve error', async () => {
    db.crmCommitment.updateMany.mockResolvedValue({ count: 0 });
    await expect(postponeCommitment('cm1', '2026-12-30')).resolves.toEqual({
      ok: false,
      error: 'El compromiso ya no está pendiente',
    });
  });

  it('cancelCommitment cancela con un update condicionado a PENDING', async () => {
    db.crmCommitment.updateMany.mockResolvedValue({ count: 1 });
    await expect(cancelCommitment('cm1')).resolves.toEqual({ ok: true, data: undefined });
    expect(db.crmCommitment.updateMany).toHaveBeenCalledWith({
      where: { id: 'cm1', companyId: 'c1', status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
  });

  it('cancelCommitment sobre uno cumplido devuelve error y no lo pisa', async () => {
    db.crmCommitment.findFirst.mockResolvedValue({ ...owned, status: 'DONE' });
    db.crmCommitment.updateMany.mockResolvedValue({ count: 0 });
    await expect(cancelCommitment('cm1')).resolves.toEqual({ ok: false, error: 'El compromiso ya no está pendiente' });
    expect(db.crmCommitment.update).not.toHaveBeenCalled();
  });
});

describe('updateCommitment: oportunidad', () => {
  const OPP = '5b0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e';
  const input = { description: 'x', party: 'US' as const, dueDate: '2026-12-30' };
  const owned = { id: 'cm1', description: 'x', status: 'PENDING', leadId: 'l1', contractorId: null, opportunityId: OPP };
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmCommitment.findFirst.mockResolvedValue(owned);
  });

  it('sin opportunityId no toca la columna', async () => {
    await updateCommitment('cm1', input);
    const { data } = (db.crmCommitment.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(data).not.toHaveProperty('opportunityId');
    expect(db.crmOpportunity.findFirst).not.toHaveBeenCalled();
  });

  it("con '' la desvincula", async () => {
    await updateCommitment('cm1', { ...input, opportunityId: '' });
    expect(db.crmCommitment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ opportunityId: null }) }));
  });

  it('con una oportunidad de otro lead rechaza y no escribe', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l2', contractorId: null });
    await expect(updateCommitment('cm1', { ...input, opportunityId: OPP })).resolves.toEqual({ ok: false, error: 'La oportunidad no es de esta empresa' });
    expect(db.crmCommitment.update).not.toHaveBeenCalled();
  });
});
