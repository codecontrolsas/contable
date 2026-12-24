import { beforeEach, describe, expect, it, vi } from 'vitest';

const startSequenceRun = vi.fn();
const stopSequenceRuns = vi.fn(async () => 1);

const db = {
  crmSequence: { findFirst: vi.fn(), create: vi.fn<(args: { data: { autoStart: boolean; steps: { create: { order: number }[] } } }) => Promise<{ id: string }>>(async () => ({ id: 's1' })), update: vi.fn(), delete: vi.fn() },
  crmSequenceStep: { deleteMany: vi.fn(), createMany: vi.fn() },
  crmSequenceRun: { findFirst: vi.fn() },
  crmOpportunity: { findFirst: vi.fn() },
  lead: { findFirst: vi.fn() },
  contractor: { findFirst: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/followup/sequences.server', () => ({ startSequenceRun, stopSequenceRuns }));
const { createSequence, updateSequence, deleteSequence, startSequence, stopSequence } = await import('./actions.server');

const input = {
  name: 'Presupuesto enviado',
  trigger: 'QUOTE_SENT' as const,
  autoStart: true,
  isActive: true,
  steps: [{ action: 'CALL' as const, description: 'Confirmar', offsetDays: 3 }],
};
const DUPLICATE = 'Ya hay una secuencia automática para ese disparador';

beforeEach(() => {
  vi.clearAllMocks();
  db.crmSequence.findFirst.mockResolvedValue(null);
});

describe('createSequence', () => {
  it('crea con los pasos numerados desde 1', async () => {
    const res = await createSequence({ ...input, steps: [...input.steps, { action: 'EMAIL', description: 'Mandar info', offsetDays: 2 }] });
    expect(res).toEqual({ ok: true, data: { id: 's1' } });
    const { data } = db.crmSequence.create.mock.calls[0][0];
    expect(data.steps.create.map((s) => s.order)).toEqual([1, 2]);
  });

  it('autoStart duplicado para el mismo disparador → error exacto', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ id: 'otra' });
    await expect(createSequence(input)).resolves.toEqual({ ok: false, error: DUPLICATE });
    expect(db.crmSequence.create).not.toHaveBeenCalled();
    const { where } = db.crmSequence.findFirst.mock.calls[0][0];
    expect(where).toMatchObject({ companyId: 'c1', trigger: 'QUOTE_SENT', autoStart: true, isActive: true });
  });

  it('una secuencia inactiva o manual no choca con la automática', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ id: 'otra' });
    await expect(createSequence({ ...input, isActive: false })).resolves.toMatchObject({ ok: true });
    await expect(createSequence({ ...input, trigger: 'MANUAL' })).resolves.toMatchObject({ ok: true });
    // MANUAL nunca queda automática
    expect(db.crmSequence.create.mock.calls[1][0].data.autoStart).toBe(false);
  });

  it('rechaza una secuencia sin pasos o con más de 10', async () => {
    await expect(createSequence({ ...input, steps: [] })).resolves.toMatchObject({ ok: false });
    const many = Array.from({ length: 11 }, () => input.steps[0]);
    await expect(createSequence({ ...input, steps: many })).resolves.toMatchObject({ ok: false });
  });
});

describe('updateSequence', () => {
  it('reemplaza los pasos y excluye a la propia secuencia del chequeo de duplicado', async () => {
    db.crmSequence.findFirst.mockResolvedValueOnce({ id: 's1' }).mockResolvedValueOnce(null);
    await expect(updateSequence('s1', input)).resolves.toEqual({ ok: true, data: undefined });
    expect(db.crmSequence.findFirst.mock.calls[1][0].where.id).toEqual({ not: 's1' });
    expect(db.crmSequenceStep.deleteMany).toHaveBeenCalledWith({ where: { sequenceId: 's1' } });
    expect(db.crmSequenceStep.createMany.mock.calls[0][0].data).toEqual([
      { order: 1, action: 'CALL', description: 'Confirmar', offsetDays: 3, sequenceId: 's1' },
    ]);
  });

  it('la validación de automática única ignora las secuencias eliminadas', async () => {
    db.crmSequence.findFirst.mockResolvedValueOnce({ id: 's1' }).mockResolvedValueOnce(null);
    await updateSequence('s1', input);
    expect(db.crmSequence.findFirst.mock.calls[1][0].where).toMatchObject({ deletedAt: null, autoStart: true, isActive: true });
  });

  it('activar otra automática del mismo disparador → error exacto', async () => {
    db.crmSequence.findFirst.mockResolvedValueOnce({ id: 's1' }).mockResolvedValueOnce({ id: 'otra' });
    await expect(updateSequence('s1', input)).resolves.toEqual({ ok: false, error: DUPLICATE });
    expect(db.crmSequenceStep.deleteMany).not.toHaveBeenCalled();
  });
});

describe('deleteSequence', () => {
  it('detiene los runs en curso (SEQUENCE_DELETED) y marca deletedAt (baja lógica), en la misma transacción', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ id: 's1' });
    await expect(deleteSequence('s1')).resolves.toEqual({ ok: true, data: undefined });
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      where: { sequenceId: 's1' },
      reason: 'SEQUENCE_DELETED',
      createdBy: 'u1',
    });
    expect(db.crmSequence.delete).not.toHaveBeenCalled();
    const upd = db.crmSequence.update.mock.calls[0][0] as { where: unknown; data: { deletedAt: Date; isActive: boolean } };
    expect(upd.where).toEqual({ id: 's1' });
    expect(upd.data.deletedAt).toBeInstanceOf(Date);
    expect(upd.data.isActive).toBe(false);
    expect(stopSequenceRuns.mock.invocationCallOrder[0]).toBeLessThan(db.crmSequence.update.mock.invocationCallOrder[0]);
  });

  it('no encuentra una secuencia ya eliminada', async () => {
    db.crmSequence.findFirst.mockResolvedValue(null);
    await deleteSequence('s1');
    expect(db.crmSequence.findFirst.mock.calls[0][0].where).toMatchObject({ id: 's1', companyId: 'c1', deletedAt: null });
  });

  it('no borra una secuencia de otra empresa', async () => {
    await expect(deleteSequence('s1')).resolves.toEqual({ ok: false, error: 'Secuencia no encontrada' });
    expect(db.crmSequence.delete).not.toHaveBeenCalled();
  });
});

describe('startSequence', () => {
  beforeEach(() => {
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: null });
  });

  it('arranca una MANUAL sobre el lead', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ trigger: 'MANUAL' });
    startSequenceRun.mockResolvedValue({ runId: 'r1' });
    await expect(startSequence({ kind: 'lead', id: 'l1' }, 's1')).resolves.toEqual({ ok: true, data: { runId: 'r1' } });
    expect(startSequenceRun).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        companyId: 'c1',
        sequenceId: 's1',
        target: { leadId: 'l1', contractorId: null, opportunityId: null },
      })
    );
  });

  it('desde el panel de una oportunidad vincula la oportunidad y su lead/cliente', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ trigger: 'LEAD_CREATED' });
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l1', contractorId: null });
    startSequenceRun.mockResolvedValue({ runId: 'r1' });
    await startSequence({ kind: 'lead', id: 'l1', opportunityId: 'o1' }, 's1');
    expect(startSequenceRun.mock.calls[0][1].target).toEqual({ leadId: 'l1', contractorId: null, opportunityId: 'o1' });
  });

  it('una secuencia QUOTE_SENT (o RENEWAL) no se arranca a mano', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ trigger: 'QUOTE_SENT' });
    await expect(startSequence({ kind: 'lead', id: 'l1' }, 's1')).resolves.toEqual({
      ok: false,
      error: 'Esta secuencia arranca sola',
    });
    expect(startSequenceRun).not.toHaveBeenCalled();
  });

  it('duplicado (el motor devuelve null) → "Esta secuencia ya está en curso"', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ trigger: 'MANUAL' });
    startSequenceRun.mockResolvedValue(null);
    await expect(startSequence({ kind: 'lead', id: 'l1' }, 's1')).resolves.toEqual({
      ok: false,
      error: 'Esta secuencia ya está en curso',
    });
  });

  it('una oportunidad de otro lead/cliente se rechaza', async () => {
    db.crmSequence.findFirst.mockResolvedValue({ trigger: 'MANUAL' });
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'otro', contractorId: null });
    await expect(startSequence({ kind: 'lead', id: 'l1', opportunityId: 'o1' }, 's1')).resolves.toMatchObject({ ok: false });
    expect(startSequenceRun).not.toHaveBeenCalled();
  });
});

describe('stopSequence', () => {
  it('detiene a mano', async () => {
    db.crmSequenceRun.findFirst.mockResolvedValue({ leadId: 'l1', contractorId: null });
    await expect(stopSequence('r1')).resolves.toEqual({ ok: true, data: undefined });
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, { companyId: 'c1', where: { runId: 'r1' }, reason: 'MANUAL', createdBy: 'u1' });
  });

  it('si ya no estaba en curso avisa', async () => {
    db.crmSequenceRun.findFirst.mockResolvedValue({ leadId: 'l1', contractorId: null });
    stopSequenceRuns.mockResolvedValueOnce(0);
    await expect(stopSequence('r1')).resolves.toEqual({ ok: false, error: 'La secuencia ya no está en curso' });
  });
});
