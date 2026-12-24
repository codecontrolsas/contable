import type { Prisma } from '@/generated/prisma/client';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));

const { transferLeadFollowupToClient } = await import('./transfer.server');

function makeTx() {
  const upd = () => ({ updateMany: vi.fn(async () => ({ count: 1 })) });
  const tx = {
    crmActivity: { ...upd(), create: vi.fn(async () => ({})) },
    crmCommitment: upd(),
    crmEmail: upd(),
    quote: upd(),
    crmOpportunity: upd(),
    contact: upd(),
  };
  return tx;
}

const input = { companyId: 'c1', leadId: 'l1', contractorId: 'k1', createdBy: 'u1' };

describe('transferLeadFollowupToClient', () => {
  it('traslada actividades, compromisos, correos y presupuestos al cliente sin filtrar por estado', async () => {
    const tx = makeTx();
    await transferLeadFollowupToClient(tx as unknown as Prisma.TransactionClient, input);
    const expected = { where: { companyId: 'c1', leadId: 'l1' }, data: { contractorId: 'k1' } };
    expect(tx.quote.updateMany).toHaveBeenCalledWith(expected);
    expect(tx.crmActivity.updateMany).toHaveBeenCalledWith(expected);
    expect(tx.crmCommitment.updateMany).toHaveBeenCalledWith(expected);
    expect(tx.crmEmail.updateMany).toHaveBeenCalledWith(expected);
  });

  it('traslada también las oportunidades al cliente', async () => {
    const tx = makeTx();
    await transferLeadFollowupToClient(tx as unknown as Prisma.TransactionClient, input);
    expect(tx.crmOpportunity.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', leadId: 'l1' },
      data: { contractorId: 'k1' },
    });
  });

  it('mueve los contactos al cliente sin tocar isPrimary', async () => {
    const tx = makeTx();
    await transferLeadFollowupToClient(tx as unknown as Prisma.TransactionClient, input);
    expect(tx.contact.updateMany).toHaveBeenCalledWith({
      where: { leadId: 'l1' },
      data: { leadId: null, contractorId: 'k1' },
    });
  });

  it('registra el evento LEAD_CONVERTED con ambos ids', async () => {
    const tx = makeTx();
    await transferLeadFollowupToClient(tx as unknown as Prisma.TransactionClient, input);
    const data = (
      tx.crmActivity.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(data).toMatchObject({
      systemEvent: 'LEAD_CONVERTED',
      leadId: 'l1',
      contractorId: 'k1',
      summary: 'Convertido a cliente',
      createdBy: 'u1',
    });
  });
});
