import { beforeEach, describe, expect, it, vi } from 'vitest';

const ensureDefaultSequences = vi.fn();
const db = {
  crmSequence: { findMany: vi.fn() },
  crmSequenceRun: { findMany: vi.fn() },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/followup/sequences.server', () => ({ ensureDefaultSequences }));
const { getSequences, getStartableSequences, getActiveRuns } = await import('./queries.server');

beforeEach(() => vi.clearAllMocks());

describe('getSequences', () => {
  it('crea las de entrada (en una transacción) antes de leer', async () => {
    db.crmSequence.findMany.mockResolvedValue([
      { id: 's1', name: 'Lead nuevo', trigger: 'LEAD_CREATED', autoStart: false, isActive: true, steps: [], _count: { runs: 2 } },
    ]);
    const res = await getSequences();
    expect(ensureDefaultSequences).toHaveBeenCalledWith(db, 'c1');
    expect(ensureDefaultSequences.mock.invocationCallOrder[0]).toBeLessThan(db.crmSequence.findMany.mock.invocationCallOrder[0]);
    expect(res).toEqual([
      { id: 's1', name: 'Lead nuevo', trigger: 'LEAD_CREATED', autoStart: false, isActive: true, steps: [], activeRuns: 2 },
    ]);
  });

  it('no lista las secuencias eliminadas', async () => {
    db.crmSequence.findMany.mockResolvedValue([]);
    await getSequences();
    expect(db.crmSequence.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', deletedAt: null });
  });
});

describe('getStartableSequences', () => {
  it('solo activas MANUAL o LEAD_CREATED de la empresa', async () => {
    db.crmSequence.findMany.mockResolvedValue([]);
    await getStartableSequences();
    expect(db.crmSequence.findMany.mock.calls[0][0].where).toEqual({
      companyId: 'c1',
      isActive: true,
      deletedAt: null,
      trigger: { in: ['MANUAL', 'LEAD_CREATED'] },
    });
  });
});

describe('getActiveRuns', () => {
  const run = (currentStep: number) => ({ id: 'r1', currentStep, sequence: { name: 'Lead nuevo', _count: { steps: 3 } } });

  it('arma paso y total; filtra por lead/cliente', async () => {
    db.crmSequenceRun.findMany.mockResolvedValue([run(2)]);
    await expect(getActiveRuns({ kind: 'lead', id: 'l1' })).resolves.toEqual([
      { id: 'r1', sequenceName: 'Lead nuevo', step: 2, total: 3 },
    ]);
    expect(db.crmSequenceRun.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', status: 'ACTIVE', leadId: 'l1' });
  });

  it('con oportunidad, solo las de esa oportunidad; no muestra "paso 4 de 3"', async () => {
    db.crmSequenceRun.findMany.mockResolvedValue([run(4)]);
    const res = await getActiveRuns({ kind: 'client', id: 'k1', opportunityId: 'o1' });
    expect(db.crmSequenceRun.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', status: 'ACTIVE', opportunityId: 'o1' });
    expect(res[0]).toMatchObject({ step: 3, total: 3 });
  });
});
