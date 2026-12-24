import { beforeEach, describe, expect, it, vi } from 'vitest';

const recordCrmEvent = vi.fn(async () => undefined);
const transferLeadFollowupToClient = vi.fn(async () => undefined);

const tx = {
  lead: { update: vi.fn(async () => ({ id: 'l1' })) },
  contractor: { create: vi.fn(async () => ({ id: 'cl1' })) },
  contact: { update: vi.fn(), create: vi.fn() },
};
const leadFindFirst = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    lead: { findFirst: leadFindFirst },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/modules/commercial/shared/followup/events.server', () => ({ recordCrmEvent }));
vi.mock('@/modules/commercial/shared/followup/transfer.server', () => ({ transferLeadFollowupToClient }));

const { updateLead, updateLeadStatus, convertLeadToClient } = await import('./actions.server');

describe('leads: eventos del historial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leadFindFirst.mockResolvedValue({ id: 'l1', status: 'NEGOTIATING', name: 'Acme', contacts: [] });
  });

  it('updateLeadStatus registra LEAD_STATUS_CHANGED al cambiar de estado', async () => {
    await updateLeadStatus('l1', 'REJECTED');
    expect(tx.lead.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { status: 'REJECTED' } });
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        companyId: 'c1',
        leadId: 'l1',
        event: 'LEAD_STATUS_CHANGED',
        summary: 'Estado: En negociación → Rechazado',
        createdBy: 'u1',
      }),
    );
  });

  it('updateLeadStatus no registra nada si el estado es el mismo', async () => {
    await updateLeadStatus('l1', 'NEGOTIATING');
    expect(recordCrmEvent).not.toHaveBeenCalled();
  });

  it('updateLead registra el evento solo si input.status cambia', async () => {
    await updateLead('l1', { name: 'Acme', status: 'CONTACTED' });
    expect(recordCrmEvent).toHaveBeenCalledTimes(1);
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ event: 'LEAD_STATUS_CHANGED', summary: 'Estado: En negociación → Contactado' }),
    );

    recordCrmEvent.mockClear();
    await updateLead('l1', { name: 'Acme', status: 'NEGOTIATING' });
    await updateLead('l1', { name: 'Acme' });
    expect(recordCrmEvent).not.toHaveBeenCalled();
  });

  it('convertLeadToClient traspasa el seguimiento dentro de la transacción con el id del cliente', async () => {
    await convertLeadToClient('l1');
    expect(transferLeadFollowupToClient).toHaveBeenCalledWith(tx, {
      companyId: 'c1',
      leadId: 'l1',
      contractorId: 'cl1',
      createdBy: 'u1',
    });
  });
});
