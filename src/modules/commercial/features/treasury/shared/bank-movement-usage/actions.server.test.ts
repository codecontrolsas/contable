import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: async () => 'co' }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const state = vi.hoisted(() => ({ doc: null as unknown }));
const findDoc = vi.hoisted(() => vi.fn(async () => state.doc));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { paymentOrder: { findFirst: findDoc }, receipt: { findFirst: findDoc } },
}));

const findMatching = vi.fn();
vi.mock('./usage.server', () => ({
  findMatchingFreeMovements: (...args: unknown[]) => findMatching(...args),
}));

const { checkPermission } = await import('@/shared/lib/permissions');
const { getConfirmationMovementOptions } = await import('./actions.server');

const candidate = { id: 'm1', date: new Date('2026-12-20'), description: 'x', amount: 1000, fromStatement: true, ownEntryNumber: null };

function pay(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    paymentMethod: 'TRANSFER',
    amount: new Prisma.Decimal('1000'),
    bankAccountId: 'cta',
    bankMovementId: null,
    bankAccount: { currency: 'ARS', bankName: 'Galicia' },
    ...overrides,
  };
}

beforeEach(() => {
  findMatching.mockReset();
  findMatching.mockResolvedValue([candidate]);
  state.doc = { date: new Date('2026-12-21'), payments: [pay()] };
});

describe('getConfirmationMovementOptions', () => {
  it('solo ofrece pagos con candidatos', async () => {
    state.doc = { date: new Date('2026-12-21'), payments: [pay(), pay({ id: 'p2' })] };
    findMatching.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([]);
    const r = await getConfirmationMovementOptions('PAYMENT_ORDER', 'op1');
    expect(r).toEqual({
      ok: true,
      data: [{ paymentId: 'p1', amount: 1000, bankLabel: 'Galicia', candidates: [candidate] }],
    });
    expect(checkPermission).toHaveBeenCalledWith('commercial.treasury.payment-orders', 'approve', { redirect: true });
  });

  it('omite pagos con movimiento ya vinculado', async () => {
    state.doc = { date: new Date('2026-12-21'), payments: [pay({ bankMovementId: 'mv' })] };
    const r = await getConfirmationMovementOptions('RECEIPT', 'r1');
    expect(r).toEqual({ ok: true, data: [] });
    expect(findMatching).not.toHaveBeenCalled();
  });

  it('cuenta en dólares no ofrece nada', async () => {
    state.doc = { date: new Date('2026-12-21'), payments: [pay({ bankAccount: { currency: 'USD', bankName: 'X' } })] };
    const r = await getConfirmationMovementOptions('PAYMENT_ORDER', 'op1');
    expect(r).toEqual({ ok: true, data: [] });
    expect(findMatching).not.toHaveBeenCalled();
  });

  it('documento confirmado o de otra empresa: error', async () => {
    state.doc = null;
    const r = await getConfirmationMovementOptions('PAYMENT_ORDER', 'op1');
    expect(r.ok).toBe(false);
    expect(findDoc).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'op1', companyId: 'co', status: 'DRAFT' } })
    );
  });
});
