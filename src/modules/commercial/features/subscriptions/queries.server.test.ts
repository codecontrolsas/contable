import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = { crmSubscription: { findMany: vi.fn() } };

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));

const { getClientSubscriptions } = await import('./queries.server');
const { subscriptionToInput } = await import('./subscription-input');

const row = (notes: string | null) => ({
  id: 's1', name: 'Mantenimiento', amount: '1000', currency: 'ARS',
  startDate: new Date('2026-01-13T00:00:00Z'), endDate: new Date('2099-01-13T00:00:00Z'),
  status: 'ACTIVE', notes, opportunities: [],
});

describe('getClientSubscriptions: notas', () => {
  beforeEach(() => vi.resetAllMocks());

  it('devuelve las notas y las pide en el select', async () => {
    db.crmSubscription.findMany.mockResolvedValue([row('Cobrar por adelantado')]);
    const [sub] = await getClientSubscriptions('k1');
    expect(sub.notes).toBe('Cobrar por adelantado');
    expect(db.crmSubscription.findMany.mock.calls[0][0].select.notes).toBe(true);
  });

  it('los valores iniciales de edición conservan las notas (sin notas: cadena vacía)', async () => {
    db.crmSubscription.findMany.mockResolvedValue([row('Cobrar por adelantado'), row(null)]);
    const [a, b] = await getClientSubscriptions('k1');
    expect(subscriptionToInput(a).notes).toBe('Cobrar por adelantado');
    expect(subscriptionToInput(b).notes).toBe('');
  });
});
