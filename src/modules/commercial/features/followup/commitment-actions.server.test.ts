import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  contact: { findFirst: vi.fn(async () => ({ id: 'ct1' })) },
  quote: { findFirst: vi.fn(async () => ({ id: 'q1' })) },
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
const { completeCommitment } = await import('./commitment-actions.server');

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
