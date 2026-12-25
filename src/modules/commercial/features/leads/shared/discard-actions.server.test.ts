import { beforeEach, describe, expect, it, vi } from 'vitest';

const recordCrmEvent = vi.fn();
const stopSequenceRuns = vi.fn();
const checkPermission = vi.fn();
const findFirst = vi.fn();
const tx = { lead: { updateMany: vi.fn() } };

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { lead: { findFirst }, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: async () => 'c1' }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: async () => 'u1' }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/modules/commercial/shared/followup/events.server', () => ({ recordCrmEvent }));
vi.mock('@/shared/lib/followup/sequences.server', () => ({ stopSequenceRuns }));

const { discardLead, recoverLead } = await import('./discard-actions.server');

beforeEach(() => {
  vi.resetAllMocks();
  tx.lead.updateMany.mockResolvedValue({ count: 1 });
  findFirst.mockResolvedValue({ status: 'NEW', discardedFrom: null });
});

describe('discardLead', () => {
  it('sin motivo, o con Otro sin nota, no descarta', async () => {
    const sinMotivo = await discardLead('l1', {} as Parameters<typeof discardLead>[1]);
    expect(sinMotivo).toEqual({ ok: false, error: 'Indicá el motivo del descarte' });
    expect(await discardLead('l1', { reason: 'OTHER', note: '  ' })).toEqual({ ok: false, error: 'Contanos el motivo' });
    expect(tx.lead.updateMany).not.toHaveBeenCalled();
  });

  it('guarda motivo y estado previo, registra el evento y detiene las secuencias', async () => {
    expect(await discardLead('l1', { reason: 'PRICE', note: 'Muy caro' })).toMatchObject({ ok: true });
    expect(checkPermission).toHaveBeenCalledWith('commercial.leads', 'update', { redirect: true });
    expect(tx.lead.updateMany).toHaveBeenCalledWith({
      where: { id: 'l1', companyId: 'c1', isActive: true, status: 'NEW' },
      data: {
        status: 'REJECTED',
        discardReason: 'PRICE',
        discardNote: 'Muy caro',
        discardedAt: expect.any(Date),
        discardedFrom: 'NEW',
      },
    });
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ leadId: 'l1', event: 'LEAD_STATUS_CHANGED', summary: 'Lead descartado: Precio — Muy caro' })
    );
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, {
      companyId: 'c1',
      where: { leadId: 'l1' },
      reason: 'LEAD_REJECTED',
      createdBy: 'u1',
    });
  });

  it.each(['CONVERTED', 'REJECTED'])('un lead %s no se puede descartar', async (status) => {
    findFirst.mockResolvedValue({ status, discardedFrom: null });
    expect(await discardLead('l1', { reason: 'PRICE' })).toMatchObject({ ok: false });
    expect(tx.lead.updateMany).not.toHaveBeenCalled();
  });

  it('si el lead cambió de estado mientras tanto, falla sin evento', async () => {
    tx.lead.updateMany.mockResolvedValue({ count: 0 });
    expect(await discardLead('l1', { reason: 'PRICE' })).toEqual({
      ok: false,
      error: 'El lead cambió de estado; actualizá la página',
    });
    expect(recordCrmEvent).not.toHaveBeenCalled();
  });
});

describe('recoverLead', () => {
  it.each([
    ['NEW', 'NEW'],
    ['CONTACTED', 'CONTACTED'],
    ['INACTIVE', 'CONTACTED'],
    [null, 'CONTACTED'],
  ])('descartado desde %s vuelve a %s y limpia el motivo', async (discardedFrom, status) => {
    findFirst.mockResolvedValue({ status: 'REJECTED', discardedFrom });
    expect(await recoverLead('l1')).toMatchObject({ ok: true });
    expect(tx.lead.updateMany).toHaveBeenCalledWith({
      where: { id: 'l1', companyId: 'c1', isActive: true, status: 'REJECTED' },
      data: { status, discardReason: null, discardNote: null, discardedAt: null, discardedFrom: null },
    });
    expect(recordCrmEvent).toHaveBeenCalledTimes(1);
  });

  it('un lead que no está descartado no se recupera', async () => {
    expect(await recoverLead('l1')).toEqual({ ok: false, error: 'El lead no está descartado' });
  });
});
