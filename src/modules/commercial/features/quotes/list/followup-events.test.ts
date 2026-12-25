import { beforeEach, describe, expect, it, vi } from 'vitest';

const recordCrmEvent = vi.fn(async () => undefined);
const transferLeadFollowupToClient = vi.fn(async () => undefined);
const autoStartSequence = vi.fn(async () => null);
const stopSequenceRuns = vi.fn(async () => 0);

const tx = {
  quote: {
    findMany: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(async () => ({})),
    create: vi.fn(async () => ({ id: 'qn', number: 'P-0009', total: 0 })),
  },
  quoteLine: { deleteMany: vi.fn(async () => ({})) },
  crmOpportunity: { findFirst: vi.fn(), updateMany: vi.fn() },
  lead: { findFirst: vi.fn(), update: vi.fn(async () => ({})) },
  contractor: { create: vi.fn(async () => ({ id: 'cl1' })) },
};
const quoteFindFirst = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    quote: { findFirst: quoteFindFirst, findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
    lead: { findFirst: vi.fn(async () => ({ id: 'l1' })) },
    contractor: { findFirst: vi.fn(async () => ({ id: 'k1' })) },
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

const { updateQuoteStatus, getQuoteById, getQuotesPaginated, createCustomerFromLead, createQuote, updateQuote, duplicateQuote } = await import(
  './actions.server'
);

const OPP = '5b0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e';
const draft = (opportunityId: string | null) => ({
  id: 'q1',
  status: 'DRAFT',
  number: 'P-0007',
  contractorId: null,
  leadId: 'l1',
  opportunityId,
  lines: [{ id: 'x' }],
});
const formData = (extra: Record<string, unknown> = {}) => ({
  recipientType: 'lead',
  leadId: '8d0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e',
  issueDate: '2026-12-24',
  currency: 'ARS',
  lines: [{ productId: '9d0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e', description: 'x', quantity: '1', unitPrice: '100', vatRate: '21' }],
  ...extra,
});

describe('presupuestos: eventos del historial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.crmOpportunity.updateMany.mockResolvedValue({ count: 0 });
    tx.quote.updateMany.mockResolvedValue({ count: 1 });
  });

  it('updateQuoteStatus: si otro cambio ganó la carrera falla sin registrar evento ni arrancar secuencia', async () => {
    quoteFindFirst.mockResolvedValue(draft(null));
    tx.quote.updateMany.mockResolvedValue({ count: 0 });
    await expect(updateQuoteStatus('q1', 'SENT')).rejects.toThrow('No se puede cambiar de DRAFT a SENT');
    expect(tx.quote.updateMany).toHaveBeenCalledWith({
      where: { id: 'q1', companyId: 'c1', status: 'DRAFT' },
      data: { status: 'SENT' },
    });
    expect(recordCrmEvent).not.toHaveBeenCalled();
    expect(autoStartSequence).not.toHaveBeenCalled();
  });

  it('updateQuoteStatus(SENT) registra QUOTE_SENT con el lead del presupuesto', async () => {
    quoteFindFirst.mockResolvedValue({
      id: 'q1',
      status: 'DRAFT',
      number: 'P-0007',
      contractorId: null,
      leadId: 'l1',
      opportunityId: null,
      lines: [{ id: 'x' }],
    });
    await updateQuoteStatus('q1', 'SENT');
    expect(tx.quote.updateMany).toHaveBeenCalled();
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        companyId: 'c1',
        leadId: 'l1',
        contractorId: null,
        quoteId: 'q1',
        event: 'QUOTE_SENT',
        summary: 'Presupuesto P-0007 enviado',
        createdBy: 'u1',
      }),
    );
  });

  it('updateQuoteStatus(SENT) arranca la secuencia QUOTE_SENT con el presupuesto, lead, cliente y oportunidad', async () => {
    quoteFindFirst.mockResolvedValue(draft(OPP));
    await updateQuoteStatus('q1', 'SENT');
    expect(autoStartSequence).toHaveBeenCalledWith(tx, {
      companyId: 'c1',
      trigger: 'QUOTE_SENT',
      target: { quoteId: 'q1', leadId: 'l1', contractorId: null, opportunityId: OPP },
      createdBy: 'u1',
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('updateQuoteStatus(ACCEPTED / REJECTED) detiene las secuencias del presupuesto', async () => {
    for (const status of ['ACCEPTED', 'REJECTED']) {
      stopSequenceRuns.mockClear();
      quoteFindFirst.mockResolvedValue({ ...draft(null), status: 'SENT' });
      await updateQuoteStatus('q1', status);
      expect(stopSequenceRuns).toHaveBeenCalledWith(tx, { companyId: 'c1', where: { quoteId: 'q1' }, reason: 'QUOTE_CLOSED', createdBy: 'u1' });
    }
    expect(autoStartSequence).not.toHaveBeenCalled();
  });

  it('el vencimiento automático detiene las secuencias de cada presupuesto vencido', async () => {
    tx.quote.findMany.mockResolvedValueOnce([
      { id: 'q1', number: 'P-0001', leadId: 'l1', contractorId: null, opportunityId: null },
      { id: 'q2', number: 'P-0002', leadId: null, contractorId: 'cl9', opportunityId: null },
    ]);
    tx.quote.updateMany.mockResolvedValueOnce({ count: 2 });
    await getQuotesPaginated({});
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, expect.objectContaining({ where: { quoteId: 'q1' }, reason: 'QUOTE_CLOSED' }));
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, expect.objectContaining({ where: { quoteId: 'q2' }, reason: 'QUOTE_CLOSED' }));
  });

  it('getQuoteById vence el presupuesto SENT atrasado y detiene sus secuencias en la misma transacción', async () => {
    const zero = { toString: () => '0', valueOf: () => 0 };
    const overdue = () => ({
      id: 'q1', status: 'SENT', number: 'P-0001', leadId: 'l1', contractorId: null, opportunityId: null,
      expirationDate: new Date('2020-01-01'), subtotal: zero, vatAmount: zero, total: zero, totalBeforeDiscount: zero,
      discountTotal: zero, globalDiscountPercent: null, globalDiscountAmount: null, lines: [],
    });
    quoteFindFirst.mockResolvedValueOnce(overdue());
    tx.quote.updateMany.mockResolvedValueOnce({ count: 1 });
    await getQuoteById('q1');
    expect(stopSequenceRuns).toHaveBeenCalledWith(tx, { companyId: 'c1', where: { quoteId: 'q1' }, reason: 'QUOTE_CLOSED', createdBy: 'u1' });

    stopSequenceRuns.mockClear();
    quoteFindFirst.mockResolvedValueOnce(overdue());
    tx.quote.updateMany.mockResolvedValueOnce({ count: 0 });
    await getQuoteById('q1');
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('checkExpiredQuotes registra QUOTE_EXPIRED una vez por presupuesto vencido, y nada la segunda vez', async () => {
    tx.quote.findMany.mockResolvedValueOnce([
      { id: 'q1', number: 'P-0001', leadId: 'l1', contractorId: null },
      { id: 'q2', number: 'P-0002', leadId: null, contractorId: 'cl9' },
    ]);
    tx.quote.updateMany.mockResolvedValueOnce({ count: 2 });
    await getQuotesPaginated({});
    expect(tx.quote.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['q1', 'q2'] }, status: 'SENT' },
      data: { status: 'EXPIRED' },
    });
    expect(recordCrmEvent).toHaveBeenCalledTimes(2);
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ quoteId: 'q2', contractorId: 'cl9', event: 'QUOTE_EXPIRED', summary: 'Presupuesto P-0002 vencido' }),
    );

    recordCrmEvent.mockClear();
    tx.quote.findMany.mockResolvedValueOnce([]);
    await getQuotesPaginated({});
    expect(recordCrmEvent).not.toHaveBeenCalled();
  });

  it('createCustomerFromLead traspasa el seguimiento dentro de la transacción', async () => {
    tx.lead.findFirst.mockResolvedValue({ id: 'l1', website: 'https://acme.com' });
    await createCustomerFromLead('l1', 'q1', { name: 'Acme', taxId: '30', taxCondition: 'EXENTO' });
    expect(tx.contractor.create).toHaveBeenCalledWith({ data: expect.objectContaining({ website: 'https://acme.com' }) });
    expect(transferLeadFollowupToClient).toHaveBeenCalledWith(tx, {
      companyId: 'c1',
      leadId: 'l1',
      contractorId: 'cl1',
      createdBy: 'u1',
    });
  });

  it('updateQuoteStatus(SENT) con oportunidad en CONTACT la pasa a QUOTE_SENT con dos eventos que llevan opportunityId', async () => {
    quoteFindFirst.mockResolvedValue(draft(OPP));
    tx.crmOpportunity.updateMany.mockResolvedValue({ count: 1 });
    tx.crmOpportunity.findFirst.mockResolvedValue({ name: 'Obra norte', leadId: 'l1', contractorId: null });
    await updateQuoteStatus('q1', 'SENT');
    expect(tx.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { id: OPP, companyId: 'c1', stage: 'CONTACT' },
      data: { stage: 'QUOTE_SENT', stageChangedAt: expect.any(Date) },
    });
    expect(recordCrmEvent).toHaveBeenCalledTimes(2);
    expect(recordCrmEvent).toHaveBeenCalledWith(tx, expect.objectContaining({ event: 'QUOTE_SENT', opportunityId: OPP }));
    expect(recordCrmEvent).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ event: 'OPPORTUNITY_STAGE_CHANGED', opportunityId: OPP }),
    );
  });

  it('updateQuoteStatus(SENT) con oportunidad en NEGOTIATION no cambia la etapa (solo el evento del presupuesto)', async () => {
    quoteFindFirst.mockResolvedValue(draft(OPP));
    await updateQuoteStatus('q1', 'SENT'); // updateMany devuelve count 0: no está en CONTACT
    expect(recordCrmEvent).toHaveBeenCalledTimes(1);
    expect(recordCrmEvent).toHaveBeenCalledWith(tx, expect.objectContaining({ event: 'QUOTE_SENT', opportunityId: OPP }));
  });

  it('updateQuoteStatus(SENT) sin oportunidad no toca oportunidades', async () => {
    quoteFindFirst.mockResolvedValue(draft(null));
    await updateQuoteStatus('q1', 'SENT');
    expect(tx.crmOpportunity.updateMany).not.toHaveBeenCalled();
  });

  it('el vencimiento automático lleva el opportunityId del presupuesto', async () => {
    tx.quote.findMany.mockResolvedValueOnce([{ id: 'q1', number: 'P-0001', leadId: 'l1', contractorId: null, opportunityId: OPP }]);
    tx.quote.updateMany.mockResolvedValueOnce({ count: 1 });
    await getQuotesPaginated({});
    expect(recordCrmEvent).toHaveBeenCalledWith(tx, expect.objectContaining({ event: 'QUOTE_EXPIRED', opportunityId: OPP }));
  });

  it('createQuote con oportunidad la valida dentro de la transacción y la guarda', async () => {
    const leadId = '8d0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e';
    tx.crmOpportunity.findFirst.mockResolvedValue({ leadId, contractorId: null });
    await createQuote(formData({ leadId, opportunityId: OPP }));
    expect(tx.crmOpportunity.findFirst).toHaveBeenCalled();
    expect(tx.quote.create).toHaveBeenCalledWith({ data: expect.objectContaining({ opportunityId: OPP }) });
  });

  it("createQuote con opportunityId '' guarda null", async () => {
    await createQuote(formData({ opportunityId: '' }));
    expect(tx.quote.create).toHaveBeenCalledWith({ data: expect.objectContaining({ opportunityId: null }) });
  });

  it('createQuote rechaza una oportunidad de otro lead y no crea el presupuesto', async () => {
    tx.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'otro', contractorId: null });
    await expect(createQuote(formData({ opportunityId: OPP }))).rejects.toThrow('La oportunidad no es de esta empresa');
    expect(tx.quote.create).not.toHaveBeenCalled();
  });

  it('updateQuote sin opportunityId no escribe la columna y no revalida si el presupuesto no tenía oportunidad', async () => {
    quoteFindFirst.mockResolvedValue({ id: 'q1', status: 'DRAFT', opportunityId: null });
    await updateQuote('q1', formData());
    const { data } = (tx.quote.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(data).not.toHaveProperty('opportunityId');
    expect(tx.crmOpportunity.findFirst).not.toHaveBeenCalled();
  });

  it('updateQuote sin opportunityId conserva la columna si el destinatario sigue siendo el de la oportunidad', async () => {
    const leadId = '8d0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e';
    quoteFindFirst.mockResolvedValue({ id: 'q1', status: 'DRAFT', opportunityId: OPP });
    tx.crmOpportunity.findFirst.mockResolvedValue({ leadId, contractorId: null });
    await updateQuote('q1', formData({ leadId }));
    const { data } = (tx.quote.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(data).not.toHaveProperty('opportunityId');
  });

  it('updateQuote sin opportunityId rechaza si el destinatario cambió y la oportunidad existente ya no coincide', async () => {
    quoteFindFirst.mockResolvedValue({ id: 'q1', status: 'DRAFT', opportunityId: OPP });
    tx.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'otro', contractorId: null });
    await expect(updateQuote('q1', formData())).rejects.toThrow('La oportunidad no es de esta empresa');
    expect(tx.quote.update).not.toHaveBeenCalled();
  });

  it('updateQuote rechaza si al cambiar de destinatario la oportunidad ya no coincide', async () => {
    quoteFindFirst.mockResolvedValue({ id: 'q1', status: 'DRAFT' });
    tx.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'otro', contractorId: null });
    await expect(updateQuote('q1', formData({ opportunityId: OPP }))).rejects.toThrow('La oportunidad no es de esta empresa');
    expect(tx.quote.update).not.toHaveBeenCalled();
  });

  it('updateQuote con opportunityId vacío la desvincula', async () => {
    quoteFindFirst.mockResolvedValue({ id: 'q1', status: 'DRAFT' });
    await updateQuote('q1', formData({ opportunityId: '' }));
    expect(tx.quote.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ opportunityId: null }) }));
  });

  it('duplicateQuote conserva opportunityId', async () => {
    quoteFindFirst.mockResolvedValue({
      id: 'q1', contractorId: null, leadId: 'l1', opportunityId: OPP, number: 'P-0007', issueDate: new Date(), expirationDate: null,
      currency: 'ARS', subtotal: 1, vatAmount: 0, total: 1, globalDiscountPercent: null, globalDiscountAmount: null,
      totalBeforeDiscount: 1, discountTotal: 0, notes: null, conditions: null, lines: [],
    });
    await duplicateQuote('q1');
    expect(tx.quote.create).toHaveBeenCalledWith({ data: expect.objectContaining({ opportunityId: OPP }) });
  });
});
