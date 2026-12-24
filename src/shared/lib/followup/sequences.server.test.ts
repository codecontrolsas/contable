import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FollowupDb } from './events.server';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));

const {
  startSequenceRun,
  autoStartSequence,
  advanceSequenceOnCommitmentDone,
  stopSequenceRuns,
  ensureDefaultSequences,
} = await import('./sequences.server');

const mocks = {
  $executeRaw: vi.fn(),
  crmSequence: { findFirst: vi.fn(), create: vi.fn() },
  crmSequenceRun: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  crmCommitment: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  crmActivity: { create: vi.fn() },
};
const db = mocks as unknown as FollowupDb;

const quoteSteps = [
  { order: 1, action: 'CALL', description: 'Confirmar que recibió el presupuesto', offsetDays: 3 },
  { order: 2, action: 'WHATSAPP', description: 'Consultar si tiene dudas', offsetDays: 4 },
  { order: 3, action: 'CALL', description: 'Cerrar o conocer el motivo', offsetDays: 7 },
];
const links = { leadId: null, contractorId: 'k1', opportunityId: 'o1', quoteId: 'q1' };

function firstArg(fn: ReturnType<typeof vi.fn>, call = 0) {
  return (fn.mock.calls[call] as unknown as [{ data: Record<string, unknown> }])[0].data;
}
function commitmentWithRun(step: number, run: Record<string, unknown> = {}) {
  return {
    sequenceStep: step,
    sequenceRun: {
      id: 'r1',
      ...links,
      subscription: null,
      sequence: { name: 'Presupuesto enviado', trigger: 'QUOTE_SENT', steps: quoteSteps },
      ...run,
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.crmSequenceRun.create.mockResolvedValue({ id: 'r1' });
});

describe('startSequenceRun', () => {
  const input = {
    companyId: 'c1',
    sequenceId: 's1',
    target: { quoteId: 'q1', contractorId: 'k1', opportunityId: 'o1' },
    createdBy: 'u1',
    today: '2026-12-24',
  };

  it('crea run, compromiso del paso 1 y evento', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({
      id: 's1',
      name: 'Presupuesto enviado',
      trigger: 'QUOTE_SENT',
      steps: quoteSteps,
    });
    mocks.crmSequenceRun.findFirst.mockResolvedValue(null);
    expect(await startSequenceRun(db, input)).toEqual({ runId: 'r1' });
    expect(mocks.crmSequenceRun.findFirst.mock.calls[0][0].where).toMatchObject({
      status: 'ACTIVE',
      quoteId: 'q1',
    });
    expect(firstArg(mocks.crmSequenceRun.create)).toMatchObject({ currentStep: 1, quoteId: 'q1' });
    const c = firstArg(mocks.crmCommitment.create);
    expect(c).toMatchObject({
      party: 'US',
      description: 'Llamar: Confirmar que recibió el presupuesto',
      sequenceRunId: 'r1',
      sequenceStep: 1,
      contractorId: 'k1',
      opportunityId: 'o1',
    });
    expect((c.dueDate as Date).toISOString().slice(0, 10)).toBe('2026-12-27');
    expect(firstArg(mocks.crmActivity.create)).toMatchObject({
      systemEvent: 'SEQUENCE_STARTED',
      summary: 'Secuencia iniciada: Presupuesto enviado',
      quoteId: 'q1',
      opportunityId: 'o1',
    });
  });

  it('con un run ACTIVE del mismo presupuesto devuelve null sin crear nada', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({
      id: 's1',
      name: 'Presupuesto enviado',
      trigger: 'QUOTE_SENT',
      steps: quoteSteps,
    });
    mocks.crmSequenceRun.findFirst.mockResolvedValue({ id: 'old' });
    expect(await startSequenceRun(db, input)).toBeNull();
    expect(mocks.crmSequenceRun.create).not.toHaveBeenCalled();
    expect(mocks.crmCommitment.create).not.toHaveBeenCalled();
    expect(mocks.crmActivity.create).not.toHaveBeenCalled();
  });

  it('toma el lock advisory antes de buscar duplicados', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({
      id: 's1',
      name: 'Presupuesto enviado',
      trigger: 'QUOTE_SENT',
      steps: quoteSteps,
    });
    mocks.crmSequenceRun.findFirst.mockResolvedValue(null);
    await startSequenceRun(db, input);
    expect(mocks.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, key] = mocks.$executeRaw.mock.calls[0] as unknown as [string[], string];
    expect(strings.join('?')).toContain('pg_advisory_xact_lock');
    expect(key).toBe('crm-seq:s1:quote:q1');
    expect(mocks.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.crmSequenceRun.findFirst.mock.invocationCallOrder[0]
    );
  });

  it('MANUAL: el duplicado se busca por oportunidad', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({
      id: 's2',
      name: 'Manual',
      trigger: 'MANUAL',
      steps: quoteSteps,
    });
    mocks.crmSequenceRun.findFirst.mockResolvedValue({ id: 'old' });
    const res = await startSequenceRun(db, {
      ...input,
      sequenceId: 's2',
      target: { opportunityId: 'o1', leadId: 'l1' },
    });
    expect(res).toBeNull();
    expect(mocks.crmSequenceRun.findFirst.mock.calls[0][0].where).toMatchObject({
      sequenceId: 's2',
      status: 'ACTIVE',
      opportunityId: 'o1',
    });
    expect(mocks.$executeRaw.mock.calls[0][1]).toBe('crm-seq:s2:opportunity:o1');
    expect(mocks.crmSequenceRun.create).not.toHaveBeenCalled();
  });

  it('objetivo sin ids: ni lock ni chequeo de duplicado', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({
      id: 's2',
      name: 'Manual',
      trigger: 'MANUAL',
      steps: quoteSteps,
    });
    expect(await startSequenceRun(db, { ...input, sequenceId: 's2', target: {} })).toEqual({
      runId: 'r1',
    });
    expect(mocks.$executeRaw).not.toHaveBeenCalled();
    expect(mocks.crmSequenceRun.findFirst).not.toHaveBeenCalled();
  });

  it('secuencia inexistente, inactiva o sin pasos: null', async () => {
    mocks.crmSequence.findFirst.mockResolvedValueOnce(null);
    expect(await startSequenceRun(db, input)).toBeNull();
    mocks.crmSequence.findFirst.mockResolvedValueOnce({
      id: 's1',
      name: 'x',
      trigger: 'MANUAL',
      steps: [],
    });
    expect(await startSequenceRun(db, input)).toBeNull();
    expect(mocks.crmSequenceRun.create).not.toHaveBeenCalled();
  });

  it('solo busca secuencias no eliminadas', async () => {
    mocks.crmSequence.findFirst.mockResolvedValueOnce(null);
    await startSequenceRun(db, input);
    expect(mocks.crmSequence.findFirst.mock.calls[0][0].where).toMatchObject({ isActive: true, deletedAt: null });
  });

  it('RENEWAL usa el vencimiento hacia atrás', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({
      id: 's1',
      name: 'Renovación de abono',
      trigger: 'RENEWAL',
      steps: [{ order: 1, action: 'REMINDER', description: 'Avisar', offsetDays: 30 }],
    });
    mocks.crmSequenceRun.findFirst.mockResolvedValue(null);
    await startSequenceRun(db, {
      ...input,
      target: { subscriptionId: 'sub1', contractorId: 'k1' },
      renewalEndKey: '2027-01-20',
    });
    expect(mocks.crmSequenceRun.findFirst.mock.calls[0][0].where).toMatchObject({
      subscriptionId: 'sub1',
    });
    const due = firstArg(mocks.crmCommitment.create).dueDate as Date;
    expect(due.toISOString().slice(0, 10)).toBe('2026-12-24');
  });
});

describe('autoStartSequence', () => {
  it('sin secuencia autoStart activa devuelve null', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue(null);
    const res = await autoStartSequence(db, {
      companyId: 'c1',
      trigger: 'QUOTE_SENT',
      target: { quoteId: 'q1' },
      createdBy: 'u1',
      today: '2026-12-24',
    });
    expect(res).toBeNull();
    expect(mocks.crmSequence.findFirst.mock.calls[0][0].where).toMatchObject({
      trigger: 'QUOTE_SENT',
      isActive: true,
      autoStart: true,
      deletedAt: null,
    });
    expect(mocks.crmSequenceRun.create).not.toHaveBeenCalled();
  });
});

describe('advanceSequenceOnCommitmentDone', () => {
  const input = {
    companyId: 'c1',
    commitmentId: 'm1',
    completedKey: '2026-12-28',
    createdBy: 'u1',
    today: '2026-12-28',
  };

  it('compromiso fuera de un run: null', async () => {
    mocks.crmCommitment.findFirst.mockResolvedValue({ sequenceStep: null, sequenceRun: null });
    expect(await advanceSequenceOnCommitmentDone(db, input)).toBeNull();
    expect(mocks.crmSequenceRun.updateMany).not.toHaveBeenCalled();
  });

  it('paso 1 de 3: crea el paso 2 desde el día de completado', async () => {
    mocks.crmCommitment.findFirst.mockResolvedValue(commitmentWithRun(1));
    mocks.crmSequenceRun.updateMany.mockResolvedValue({ count: 1 });
    const res = await advanceSequenceOnCommitmentDone(db, input);
    expect(res).toEqual({ nextDueKey: '2027-01-01', action: 'WHATSAPP' });
    expect(mocks.crmSequenceRun.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'r1', status: 'ACTIVE', currentStep: 1 },
      data: { currentStep: 2 },
    });
    const c = firstArg(mocks.crmCommitment.create);
    expect(c).toMatchObject({
      description: 'WhatsApp: Consultar si tiene dudas',
      sequenceStep: 2,
      sequenceRunId: 'r1',
    });
    expect((c.dueDate as Date).toISOString().slice(0, 10)).toBe('2027-01-01');
  });

  it('count 0 (otro lo avanzó): null y ningún compromiso', async () => {
    mocks.crmCommitment.findFirst.mockResolvedValue(commitmentWithRun(1));
    mocks.crmSequenceRun.updateMany.mockResolvedValue({ count: 0 });
    expect(await advanceSequenceOnCommitmentDone(db, input)).toBeNull();
    expect(mocks.crmCommitment.create).not.toHaveBeenCalled();
    expect(mocks.crmActivity.create).not.toHaveBeenCalled();
  });

  it('paso 3 de 3: completa el run, evento y sin compromiso nuevo', async () => {
    mocks.crmCommitment.findFirst.mockResolvedValue(commitmentWithRun(3));
    mocks.crmSequenceRun.updateMany.mockResolvedValue({ count: 1 });
    expect(await advanceSequenceOnCommitmentDone(db, input)).toBeNull();
    expect(mocks.crmSequenceRun.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'COMPLETED',
    });
    expect(mocks.crmSequenceRun.updateMany.mock.calls[0][0].data.endedAt).toBeInstanceOf(Date);
    expect(mocks.crmCommitment.create).not.toHaveBeenCalled();
    expect(firstArg(mocks.crmActivity.create)).toMatchObject({
      systemEvent: 'SEQUENCE_COMPLETED',
      summary: 'Secuencia completada: Presupuesto enviado',
    });
  });

  it('RENEWAL: paso 2 (15 días antes) con vencimiento 2027-01-20 vence el 2027-01-05', async () => {
    mocks.crmCommitment.findFirst.mockResolvedValue(
      commitmentWithRun(1, {
        subscription: { endDate: new Date('2027-01-20T00:00:00.000Z') },
        sequence: {
          name: 'Renovación de abono',
          trigger: 'RENEWAL',
          steps: [
            { order: 1, action: 'REMINDER', description: 'Avisar', offsetDays: 30 },
            { order: 2, action: 'EMAIL', description: 'Enviar propuesta', offsetDays: 15 },
          ],
        },
      })
    );
    mocks.crmSequenceRun.updateMany.mockResolvedValue({ count: 1 });
    const res = await advanceSequenceOnCommitmentDone(db, {
      ...input,
      completedKey: '2026-12-21',
      today: '2026-12-21',
    });
    expect(res).toEqual({ nextDueKey: '2027-01-05', action: 'EMAIL' });
    expect((firstArg(mocks.crmCommitment.create).dueDate as Date).toISOString().slice(0, 10)).toBe(
      '2027-01-05'
    );
  });
});

describe('stopSequenceRuns', () => {
  it('detiene, cancela pendientes y registra el motivo', async () => {
    mocks.crmSequenceRun.findMany.mockResolvedValue([
      { id: 'r1', ...links, sequence: { name: 'Presupuesto enviado' } },
    ]);
    mocks.crmSequenceRun.updateMany.mockResolvedValue({ count: 1 });
    const n = await stopSequenceRuns(db, {
      companyId: 'c1',
      where: { opportunityId: 'o1' },
      reason: 'OPPORTUNITY_CLOSED',
      createdBy: 'u1',
    });
    expect(n).toBe(1);
    expect(mocks.crmSequenceRun.findMany.mock.calls[0][0].where).toMatchObject({
      companyId: 'c1',
      status: 'ACTIVE',
      opportunityId: 'o1',
    });
    expect(mocks.crmSequenceRun.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'STOPPED',
      stopReason: 'OPPORTUNITY_CLOSED',
    });
    expect(mocks.crmCommitment.updateMany.mock.calls[0][0]).toMatchObject({
      where: { sequenceRunId: 'r1', status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    expect(firstArg(mocks.crmActivity.create)).toMatchObject({
      systemEvent: 'SEQUENCE_STOPPED',
      summary: 'Secuencia detenida: Presupuesto enviado (La oportunidad se cerró)',
    });
  });

  it('un run que otro ya detuvo no cuenta ni registra evento', async () => {
    mocks.crmSequenceRun.findMany.mockResolvedValue([
      { id: 'r1', ...links, sequence: { name: 'X' } },
    ]);
    mocks.crmSequenceRun.updateMany.mockResolvedValue({ count: 0 });
    const n = await stopSequenceRuns(db, {
      companyId: 'c1',
      where: { quoteId: 'q1', trigger: 'QUOTE_SENT' },
      reason: 'QUOTE_CLOSED',
      createdBy: 'u1',
    });
    expect(n).toBe(0);
    expect(mocks.crmCommitment.updateMany).not.toHaveBeenCalled();
    expect(mocks.crmActivity.create).not.toHaveBeenCalled();
  });
});

describe('ensureDefaultSequences', () => {
  it('crea las 3 de entrada si no hay ninguna, tras tomar el lock', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue(null);
    await ensureDefaultSequences(db, 'c1');
    expect(mocks.$executeRaw.mock.calls[0][1]).toBe('crm-seq-defaults:c1');
    expect(mocks.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.crmSequence.findFirst.mock.invocationCallOrder[0]
    );
    expect(mocks.crmSequence.create).toHaveBeenCalledTimes(3);
    expect(firstArg(mocks.crmSequence.create)).toMatchObject({
      companyId: 'c1',
      name: 'Presupuesto enviado',
    });
  });
  it('no vuelve a crearlas si solo quedan secuencias eliminadas (no filtra deletedAt)', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({ id: 'borrada' });
    await ensureDefaultSequences(db, 'c1');
    expect(mocks.crmSequence.findFirst.mock.calls[0][0].where).toEqual({ companyId: 'c1' });
    expect(mocks.crmSequence.create).not.toHaveBeenCalled();
  });
  it('no hace nada si ya hay', async () => {
    mocks.crmSequence.findFirst.mockResolvedValue({ id: 's' });
    await ensureDefaultSequences(db, 'c1');
    expect(mocks.crmSequence.create).not.toHaveBeenCalled();
  });
});
