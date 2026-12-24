import { beforeEach, describe, expect, it, vi } from 'vitest';

const stopSequenceRuns = vi.fn(async () => 0);
const closeRenewal = vi.fn(async () => undefined);

const db = {
  lead: { findFirst: vi.fn() },
  contractor: { findFirst: vi.fn() },
  quote: { findFirst: vi.fn(), updateMany: vi.fn() },
  crmOpportunity: {
    create: vi.fn(async () => ({ id: 'o1' })),
    findFirst: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  crmSequenceRun: { updateMany: vi.fn() },
  crmCommitment: { updateMany: vi.fn() },
  crmActivity: { create: vi.fn(async () => ({ id: 'a1' })) },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/followup/sequences.server', () => ({ stopSequenceRuns }));
vi.mock('@/shared/lib/followup/renewals.server', () => ({ closeRenewal }));
const { createOpportunity, changeOpportunityStage, linkQuoteToOpportunity, deleteOpportunity } = await import('./actions.server');

const baseInput = { name: 'Flota', currency: 'ARS' as const };
const owned = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'Flota',
  stage: 'NEGOTIATION',
  leadId: 'l1',
  contractorId: null,
  lead: { status: 'CONTACTED', convertedToClientId: null },
  ...over,
});

describe('createOpportunity', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sobre un lead convertido escribe leadId y contractorId y registra el evento', async () => {
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: 'k1' });
    await expect(createOpportunity({ kind: 'lead', id: 'l1' }, baseInput)).resolves.toEqual({ ok: true, data: { id: 'o1' } });
    expect(db.crmOpportunity.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ companyId: 'c1', leadId: 'l1', contractorId: 'k1', createdBy: 'u1' }) })
    );
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'OPPORTUNITY_CREATED', summary: 'Oportunidad creada: Flota', opportunityId: 'o1' }),
    });
  });
});

describe('changeOpportunityStage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmOpportunity.findFirst.mockResolvedValue(owned());
    db.crmOpportunity.updateMany.mockResolvedValue({ count: 1 });
  });

  it('a la misma etapa en la que ya está falla por validación, sin updateMany ni evento', async () => {
    const result = await changeOpportunityStage('o1', { stage: 'NEGOTIATION', fromStage: 'NEGOTIATION' });
    expect(result.ok).toBe(false);
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });

  it('a LOST sin motivo falla por validación, sin updateMany ni evento', async () => {
    const result = await changeOpportunityStage('o1', { stage: 'LOST', fromStage: 'NEGOTIATION' });
    expect(result.ok).toBe(false);
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });

  it('a LOST con motivo OTHER sin nota falla por validación', async () => {
    const result = await changeOpportunityStage('o1', { stage: 'LOST', fromStage: 'NEGOTIATION', lossReason: 'OTHER' });
    expect(result.ok).toBe(false);
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
  });

  it('con fromStage desactualizado devuelve el error exacto y no registra evento', async () => {
    db.crmOpportunity.updateMany.mockResolvedValue({ count: 0 });
    await expect(changeOpportunityStage('o1', { stage: 'WON', fromStage: 'CONTACT' })).resolves.toEqual({
      ok: false,
      error: 'La oportunidad cambió de etapa; actualizá la página',
    });
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1', companyId: 'c1', stage: 'CONTACT' } })
    );
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });

  it('WON sobre un lead sin convertir ofrece la conversión', async () => {
    await expect(changeOpportunityStage('o1', { stage: 'WON', fromStage: 'NEGOTIATION' })).resolves.toEqual({
      ok: true,
      data: { offerConversion: true },
    });
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', companyId: 'c1', stage: 'NEGOTIATION' },
      data: expect.objectContaining({ stage: 'WON', closedAt: expect.any(Date), stageChangedAt: expect.any(Date) }),
    });
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'OPPORTUNITY_WON', summary: 'Oportunidad ganada: Flota', opportunityId: 'o1' }),
    });
  });

  it('ganar o perder la oportunidad detiene sus secuencias en la misma transacción; mover de etapa no', async () => {
    await changeOpportunityStage('o1', { stage: 'WON', fromStage: 'NEGOTIATION' });
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      where: { opportunityId: 'o1' },
      reason: 'OPPORTUNITY_CLOSED',
      createdBy: 'u1',
    });
    stopSequenceRuns.mockClear();
    await changeOpportunityStage('o1', { stage: 'LOST', fromStage: 'NEGOTIATION', lossReason: 'PRICE' });
    expect(stopSequenceRuns).toHaveBeenCalledTimes(1);
    stopSequenceRuns.mockClear();
    await changeOpportunityStage('o1', { stage: 'CONTACT', fromStage: 'NEGOTIATION' });
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });

  it('ganar o perder cierra la renovación en la misma transacción; mover de etapa no', async () => {
    await changeOpportunityStage('o1', { stage: 'WON', fromStage: 'NEGOTIATION' });
    expect(closeRenewal).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      opportunityId: 'o1',
      stage: 'WON',
      createdBy: 'u1',
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    closeRenewal.mockClear();
    await changeOpportunityStage('o1', { stage: 'LOST', fromStage: 'NEGOTIATION', lossReason: 'PRICE' });
    expect(closeRenewal).toHaveBeenCalledWith(db, expect.objectContaining({ stage: 'LOST' }));
    closeRenewal.mockClear();
    await changeOpportunityStage('o1', { stage: 'CONTACT', fromStage: 'NEGOTIATION' });
    expect(closeRenewal).not.toHaveBeenCalled();
  });

  it('WON sobre un cliente no ofrece la conversión', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(owned({ leadId: null, contractorId: 'k1', lead: null }));
    await expect(changeOpportunityStage('o1', { stage: 'WON', fromStage: 'NEGOTIATION' })).resolves.toEqual({
      ok: true,
      data: { offerConversion: false },
    });
  });

  it('WON sobre un lead ya convertido no ofrece la conversión', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(owned({ lead: { status: 'CONVERTED', convertedToClientId: 'k1' } }));
    const result = await changeOpportunityStage('o1', { stage: 'WON', fromStage: 'NEGOTIATION' });
    expect(result).toEqual({ ok: true, data: { offerConversion: false } });
  });

  it('LOST registra el motivo en español', async () => {
    await changeOpportunityStage('o1', { stage: 'LOST', fromStage: 'NEGOTIATION', lossReason: 'PRICE' });
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ stage: 'LOST', lossReason: 'PRICE', closedAt: expect.any(Date) }) })
    );
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'OPPORTUNITY_LOST', summary: 'Oportunidad perdida: Flota (Precio)' }),
    });
  });

  it('volver de LOST a NEGOTIATION limpia closedAt, lossReason y lossNote', async () => {
    await changeOpportunityStage('o1', { stage: 'NEGOTIATION', fromStage: 'LOST' });
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', companyId: 'c1', stage: 'LOST' },
      data: { stage: 'NEGOTIATION', stageChangedAt: expect.any(Date), closedAt: null, lossReason: null, lossNote: null },
    });
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        systemEvent: 'OPPORTUNITY_STAGE_CHANGED',
        summary: 'Flota: Perdido → Negociación',
      }),
    });
  });
});

describe('linkQuoteToOpportunity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmOpportunity.findFirst.mockResolvedValue({ id: 'o1', leadId: 'l1', contractorId: null });
    db.quote.updateMany.mockResolvedValue({ count: 1 });
  });

  it('con un presupuesto de otro lead devuelve el error exacto', async () => {
    db.quote.findFirst.mockResolvedValue({ id: 'q1', status: 'SENT', leadId: 'l2', contractorId: null });
    await expect(linkQuoteToOpportunity('o1', 'q1')).resolves.toEqual({
      ok: false,
      error: 'El presupuesto no es de esta empresa',
    });
    expect(db.quote.updateMany).not.toHaveBeenCalled();
  });

  it('vincula un presupuesto enviado y avanza la oportunidad en Contacto', async () => {
    db.quote.findFirst.mockResolvedValue({ id: 'q1', status: 'SENT', leadId: 'l1', contractorId: null });
    db.crmOpportunity.updateMany.mockResolvedValue({ count: 1 });
    await expect(linkQuoteToOpportunity('o1', 'q1')).resolves.toEqual({ ok: true, data: undefined });
    expect(db.quote.updateMany).toHaveBeenCalledWith({ where: { id: 'q1', companyId: 'c1' }, data: { opportunityId: 'o1' } });
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1', companyId: 'c1', stage: 'CONTACT' } })
    );
  });

  it('traslada a la oportunidad el run activo y los compromisos pendientes del presupuesto', async () => {
    db.quote.findFirst.mockResolvedValue({ id: 'q1', status: 'SENT', leadId: 'l1', contractorId: null });
    db.crmOpportunity.updateMany.mockResolvedValue({ count: 1 });
    await linkQuoteToOpportunity('o1', 'q1');
    expect(db.crmSequenceRun.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', quoteId: 'q1', status: 'ACTIVE' },
      data: { opportunityId: 'o1' },
    });
    expect(db.crmCommitment.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', sequenceRun: { quoteId: 'q1' }, status: 'PENDING' },
      data: { opportunityId: 'o1' },
    });
  });

  it('vincula un borrador sin avanzar la oportunidad', async () => {
    db.quote.findFirst.mockResolvedValue({ id: 'q1', status: 'DRAFT', leadId: 'l1', contractorId: null });
    await linkQuoteToOpportunity('o1', 'q1');
    expect(db.crmOpportunity.updateMany).not.toHaveBeenCalled();
  });
});

describe('deleteOpportunity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmOpportunity.findFirst.mockResolvedValue(owned());
  });

  it('detiene sus secuencias (OPPORTUNITY_CLOSED) y la borra en la misma transacción', async () => {
    await expect(deleteOpportunity('o1')).resolves.toEqual({ ok: true, data: undefined });
    expect(stopSequenceRuns).toHaveBeenCalledWith(db, {
      companyId: 'c1',
      where: { opportunityId: 'o1' },
      reason: 'OPPORTUNITY_CLOSED',
      createdBy: 'u1',
    });
    expect(db.crmOpportunity.deleteMany).toHaveBeenCalledWith({ where: { id: 'o1', companyId: 'c1' } });
    expect(stopSequenceRuns.mock.invocationCallOrder[0]).toBeLessThan(db.crmOpportunity.deleteMany.mock.invocationCallOrder[0]);
  });

  it('la renovación de un abono no se elimina', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(owned({ subscriptionId: 's1' }));
    await expect(deleteOpportunity('o1')).resolves.toEqual({
      ok: false,
      error: 'Es la renovación de un abono: marcala como perdida o da de baja el abono',
    });
    expect(db.crmOpportunity.deleteMany).not.toHaveBeenCalled();
    expect(stopSequenceRuns).not.toHaveBeenCalled();
  });
});
