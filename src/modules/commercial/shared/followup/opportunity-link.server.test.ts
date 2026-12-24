import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  crmOpportunity: { findFirst: vi.fn(), updateMany: vi.fn() },
  crmActivity: { create: vi.fn(async () => ({ id: 'a1' })) },
};

vi.mock('server-only', () => ({}));
const { assertOpportunityOwner, advanceOnQuoteSent } = await import('./opportunity-link.server');

describe('assertOpportunityOwner', () => {
  beforeEach(() => vi.clearAllMocks());

  it('acepta una oportunidad del mismo lead', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l1', contractorId: null });
    await expect(
      assertOpportunityOwner(db as never, {
        companyId: 'c1',
        opportunityId: 'o1',
        leadId: 'l1',
        contractorId: null,
      })
    ).resolves.toBeUndefined();
  });

  it('acepta una oportunidad del mismo cliente', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: null, contractorId: 'k1' });
    await expect(
      assertOpportunityOwner(db as never, {
        companyId: 'c1',
        opportunityId: 'o1',
        leadId: null,
        contractorId: 'k1',
      })
    ).resolves.toBeUndefined();
  });

  it('rechaza una oportunidad de otro lead o cliente', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l2', contractorId: 'k2' });
    await expect(
      assertOpportunityOwner(db as never, {
        companyId: 'c1',
        opportunityId: 'o1',
        leadId: 'l1',
        contractorId: 'k1',
      })
    ).rejects.toThrow('La oportunidad no es de esta empresa');
  });

  it('rechaza una oportunidad inexistente o de otra empresa', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue(null);
    await expect(
      assertOpportunityOwner(db as never, {
        companyId: 'c1',
        opportunityId: 'o1',
        leadId: 'l1',
        contractorId: null,
      })
    ).rejects.toThrow('La oportunidad no es de esta empresa');
    expect(db.crmOpportunity.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1', companyId: 'c1' } })
    );
  });
});

describe('advanceOnQuoteSent', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sobre una oportunidad en Contacto avanza y registra un evento', async () => {
    db.crmOpportunity.updateMany.mockResolvedValue({ count: 1 });
    db.crmOpportunity.findFirst.mockResolvedValue({
      name: 'Flota',
      leadId: 'l1',
      contractorId: null,
    });
    await expect(
      advanceOnQuoteSent(db as never, { companyId: 'c1', opportunityId: 'o1', createdBy: 'u1' })
    ).resolves.toBe(true);
    expect(db.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', companyId: 'c1', stage: 'CONTACT' },
      data: { stage: 'QUOTE_SENT', stageChangedAt: expect.any(Date) },
    });
    expect(db.crmActivity.create).toHaveBeenCalledTimes(1);
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        systemEvent: 'OPPORTUNITY_STAGE_CHANGED',
        opportunityId: 'o1',
        summary: 'Flota: Contacto → Presupuesto enviado',
      }),
    });
  });

  it('sobre una oportunidad más avanzada (Negociación) no hace nada ni registra evento', async () => {
    db.crmOpportunity.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      advanceOnQuoteSent(db as never, { companyId: 'c1', opportunityId: 'o1', createdBy: 'u1' })
    ).resolves.toBe(false);
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });
});
