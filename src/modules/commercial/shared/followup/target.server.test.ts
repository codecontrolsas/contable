import { describe, expect, it, vi } from 'vitest';
import type { FollowupDb } from './types';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));

const { resolveTargetIds, targetWhere } = await import('./target.server');

function makeDb(lead: unknown, contractor: unknown) {
  const leadFind = vi.fn(async () => lead);
  const contractorFind = vi.fn(async () => contractor);
  return {
    db: {
      lead: { findFirst: leadFind },
      contractor: { findFirst: contractorFind },
    } as unknown as FollowupDb,
    leadFind,
    contractorFind,
  };
}

describe('resolveTargetIds', () => {
  it('un lead convertido devuelve los dos ids', async () => {
    const { db, leadFind } = makeDb({ id: 'l1', convertedToClientId: 'k1' }, null);
    expect(await resolveTargetIds(db, 'c1', { kind: 'lead', id: 'l1' })).toEqual({
      leadId: 'l1',
      contractorId: 'k1',
    });
    expect(leadFind).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'l1', companyId: 'c1' } })
    );
  });

  it('un lead sin convertir devuelve contractorId null', async () => {
    const { db } = makeDb({ id: 'l1', convertedToClientId: null }, null);
    expect(await resolveTargetIds(db, 'c1', { kind: 'lead', id: 'l1' })).toEqual({
      leadId: 'l1',
      contractorId: null,
    });
  });

  it('un cliente devuelve solo contractorId', async () => {
    const { db } = makeDb(null, { id: 'k1' });
    expect(await resolveTargetIds(db, 'c1', { kind: 'client', id: 'k1' })).toEqual({
      leadId: null,
      contractorId: 'k1',
    });
  });

  it('lanza si el lead o el cliente no pertenecen a la empresa', async () => {
    const { db } = makeDb(null, null);
    await expect(resolveTargetIds(db, 'c1', { kind: 'lead', id: 'x' })).rejects.toThrow(
      'Lead no encontrado'
    );
    await expect(resolveTargetIds(db, 'c1', { kind: 'client', id: 'x' })).rejects.toThrow(
      'Cliente no encontrado'
    );
  });
});

describe('targetWhere', () => {
  it('arma el filtro según el tipo', () => {
    expect(targetWhere({ kind: 'lead', id: 'l1' })).toEqual({ leadId: 'l1' });
    expect(targetWhere({ kind: 'client', id: 'k1' })).toEqual({ contractorId: 'k1' });
  });
});
