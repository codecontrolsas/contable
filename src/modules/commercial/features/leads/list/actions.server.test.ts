import { beforeEach, describe, expect, it, vi } from 'vitest';

const recordCrmEvent = vi.fn(async () => undefined);
const transferLeadFollowupToClient = vi.fn(async () => undefined);
const autoStartSequence = vi.fn(async () => null);
const stopSequenceRuns = vi.fn(async () => 0);

const tx = {
  contractor: { create: vi.fn(async () => ({ id: 'cl1' })) },
  lead: { update: vi.fn(async () => ({ id: 'l1' })), create: vi.fn(async () => ({ id: 'l1' })) },
  contact: { update: vi.fn(), create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
};
const leadFindFirst = vi.fn();
const leadFindMany = vi.fn(async () => []);
const leadCount = vi.fn(async () => 0);

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    lead: { findFirst: leadFindFirst, findMany: leadFindMany, count: leadCount },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/modules/commercial/shared/followup/events.server', () => ({ recordCrmEvent }));
vi.mock('@/shared/lib/followup/sequences.server', () => ({ autoStartSequence, stopSequenceRuns }));
vi.mock('@/modules/commercial/shared/followup/transfer.server', () => ({ transferLeadFollowupToClient }));

const { getLeads, createLead, updateLead, updateLeadStatus, convertLeadToClient, deleteLead } = await import('./actions.server');

describe('leads: eventos del historial', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.lead.update.mockResolvedValue({ id: 'l1' });
    tx.lead.create.mockResolvedValue({ id: 'l1' });
    tx.contractor.create.mockResolvedValue({ id: 'cl1' });
    leadFindFirst.mockResolvedValue({ id: 'l1', status: 'NEW', name: 'Acme', contacts: [] });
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
        summary: 'Estado: Nuevo → Rechazado',
        createdBy: 'u1',
      }),
    );
  });

  it('updateLeadStatus a REJECTED detiene las secuencias del lead; a otro estado no', async () => {
    await updateLeadStatus('l1', 'REJECTED');
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, { companyId: 'c1', where: { leadId: 'l1' }, reason: 'LEAD_REJECTED', createdBy: 'u1' });
    stopSequenceRuns.mockClear();
    await updateLeadStatus('l1', 'CONTACTED');
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('updateLead a REJECTED detiene las secuencias del lead; a otro estado no', async () => {
    await updateLead('l1', { name: 'Acme', status: 'REJECTED' });
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, { companyId: 'c1', where: { leadId: 'l1' }, reason: 'LEAD_REJECTED', createdBy: 'u1' });
    stopSequenceRuns.mockClear();
    await updateLead('l1', { name: 'Acme', status: 'CONTACTED' });
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('createLead arranca la secuencia LEAD_CREATED del lead nuevo dentro de la transacción', async () => {
    await createLead({ name: 'Acme' } as Parameters<typeof createLead>[0]);
    expect(autoStartSequence).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ companyId: 'c1', trigger: 'LEAD_CREATED', target: { leadId: 'l1' }, createdBy: 'u1' })
    );
  });

  it('updateLeadStatus no registra nada si el estado es el mismo', async () => {
    await updateLeadStatus('l1', 'NEW');
    expect(recordCrmEvent).not.toHaveBeenCalled();
  });

  it('updateLead registra el evento solo si input.status cambia', async () => {
    await updateLead('l1', { name: 'Acme', status: 'CONTACTED' });
    expect(recordCrmEvent).toHaveBeenCalledTimes(1);
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ event: 'LEAD_STATUS_CHANGED', summary: 'Estado: Nuevo → Contactado' }),
    );

    recordCrmEvent.mockClear();
    await updateLead('l1', { name: 'Acme', status: 'NEW' });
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

  it('el sitio web se normaliza al guardar, se rechaza si no es válido y pasa al cliente al convertir', async () => {
    await createLead({ name: 'Acme', website: 'acme.com' });
    expect(tx.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ website: 'https://acme.com' }) })
    );
    await expect(updateLead('l1', { name: 'Acme', website: 'javascript:alert(1)' })).rejects.toThrow('Sitio web inválido');
    expect(tx.lead.update).not.toHaveBeenCalled();

    leadFindFirst.mockResolvedValue({ id: 'l1', status: 'NEW', name: 'Acme', website: 'https://acme.com' });
    await convertLeadToClient('l1');
    expect(tx.contractor.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ website: 'https://acme.com' }) })
    );
  });

  it('getLeads aplica el facet Seguimiento que llega como filters.nextStep (columna de la tabla)', async () => {
    leadFindMany.mockResolvedValue([]);
    leadCount.mockResolvedValue(0);
    await getLeads({ filters: { nextStep: ['overdue'] } });
    const where = (leadFindMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where.AND).toEqual([
      { crmCommitments: { some: { status: 'PENDING', party: 'US', dueDate: { lt: expect.any(Date) } } } },
    ]);
    expect(where).not.toHaveProperty('nextStep');
  });

  describe('contacto principal', () => {
    const owned = (id: string, isPrimary: boolean) => ({ id, leadId: 'l1', contractorId: null, isPrimary });

    it('updateLead con unlinkContact promueve al contacto más antiguo que queda', async () => {
      leadFindFirst.mockResolvedValue({ id: 'l1', status: 'NEW', contacts: [{ id: 'ct1' }] });
      tx.contact.findFirst.mockResolvedValueOnce(owned('ct1', true)).mockResolvedValueOnce({ id: 'ct2' });
      await updateLead('l1', { name: 'Acme', unlinkContact: true });
      expect(tx.contact.update).toHaveBeenCalledWith({
        where: { id: 'ct1' },
        data: { leadId: null, contractorId: null, isPrimary: false },
      });
      expect(tx.contact.update).toHaveBeenCalledWith({ where: { id: 'ct2' }, data: { isPrimary: true } });
    });

    it('updateLead con contactId vincula el elegido como principal y desvincula al anterior sin promover', async () => {
      leadFindFirst.mockResolvedValue({ id: 'l1', status: 'NEW', contacts: [{ id: 'ct1' }] });
      tx.contact.findFirst
        .mockResolvedValueOnce({ id: 'ct9', leadId: null, contractorId: null, isPrimary: false }) // elegido
        .mockResolvedValueOnce(owned('ct1', false)); // anterior, ya desmarcado por 'force'
      await updateLead('l1', { name: 'Acme', contactId: 'ct9' });
      expect(tx.contact.findFirst).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: { id: 'ct9', companyId: 'c1', isActive: true } }),
      );
      expect(tx.contact.updateMany).toHaveBeenCalledWith({
        where: { companyId: 'c1', isActive: true, leadId: 'l1', id: { not: 'ct9' } },
        data: { isPrimary: false },
      });
      expect(tx.contact.update).toHaveBeenCalledWith({ where: { id: 'ct9' }, data: { isPrimary: true } });
      expect(tx.contact.update).toHaveBeenCalledWith({
        where: { id: 'ct1' },
        data: { leadId: null, contractorId: null, isPrimary: false },
      });
      expect(tx.contact.update).not.toHaveBeenCalledWith({ where: { id: 'ct2' }, data: { isPrimary: true } });
    });

    it('updateLead rechaza un contactId de otra empresa', async () => {
      leadFindFirst.mockResolvedValue({ id: 'l1', status: 'NEW', contacts: [] });
      tx.contact.findFirst.mockResolvedValue(null);
      await expect(updateLead('l1', { name: 'Acme', contactId: 'ajeno' })).rejects.toThrow('Contacto no encontrado');
      expect(tx.contact.update).not.toHaveBeenCalled();
    });

    it('createLead rechaza un contactId de otra empresa', async () => {
      tx.contact.findFirst.mockResolvedValue(null);
      await expect(createLead({ name: 'Acme', contactId: 'ajeno' })).rejects.toThrow('Contacto no encontrado');
    });

    it('createLead con contactId lo vincula como principal', async () => {
      tx.contact.findFirst.mockResolvedValue({ id: 'ct9', leadId: null, contractorId: null, isPrimary: false });
      tx.contact.count.mockResolvedValue(0);
      await createLead({ name: 'Acme', contactId: 'ct9' });
      expect(tx.contact.update).toHaveBeenLastCalledWith({ where: { id: 'ct9' }, data: { isPrimary: true } });
    });
  });
});

describe('deleteLead', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.lead.update.mockResolvedValue({ id: 'l1' });
    leadFindFirst.mockResolvedValue({ id: 'l1' });
  });

  it('da de baja el lead y detiene sus secuencias (LEAD_REJECTED) en la misma transacción', async () => {
    await expect(deleteLead('l1')).resolves.toEqual({ success: true });
    expect(tx.lead.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { isActive: false } });
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, {
      companyId: 'c1',
      where: { leadId: 'l1' },
      reason: 'LEAD_REJECTED',
      createdBy: 'u1',
    });
  });

  it('un lead inexistente no detiene nada', async () => {
    leadFindFirst.mockResolvedValue(null);
    await expect(deleteLead('l1')).rejects.toThrow('Lead no encontrado');
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });
});
