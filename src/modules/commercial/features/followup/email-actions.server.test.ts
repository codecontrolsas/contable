import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  contact: { findFirst: vi.fn(async () => ({ id: 'ct1' })) },
  quote: { findFirst: vi.fn(async () => ({ id: 'q1' })) },
  crmOpportunity: { findFirst: vi.fn() },
  lead: { findFirst: vi.fn() },
  contractor: { findFirst: vi.fn() },
  crmActivity: { create: vi.fn(async () => ({ id: 'a1' })), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
  crmCommitment: { create: vi.fn(async () => ({ id: 'cm1' })), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  crmEmail: { create: vi.fn(async () => ({ id: 'e1' })), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'u1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
const { checkPermission } = await import('@/shared/lib/permissions');
const { markEmailSent, registerEmailReply, updateEmail } = await import('./email-actions.server');

const email = (status: string, opportunityId: string | null = null) => ({
  id: 'e1',
  subject: 'Propuesta',
  status,
  leadId: 'l1',
  contractorId: null,
  opportunityId,
});

describe('markEmailSent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmEmail.updateMany.mockResolvedValue({ count: 1 });
  });

  it('marca enviado, registra el evento y crea el compromiso de seguimiento', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING'));
    await markEmailSent('e1', '2026-12-28');
    expect(checkPermission).toHaveBeenCalledWith('commercial.followup', 'update', expect.anything());
    expect(db.crmEmail.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'e1', companyId: 'c1', status: 'PENDING' } })
    );
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'EMAIL_SENT', summary: 'Correo enviado: Propuesta', emailId: 'e1' }),
    });
    expect(db.crmCommitment.create).toHaveBeenCalledTimes(1);
    expect(db.crmCommitment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        party: 'US',
        description: 'Seguimiento: Propuesta',
        dueDate: new Date('2026-12-28T00:00:00.000Z'),
        emailId: 'e1',
        leadId: 'l1',
      }),
    });
  });

  it('un correo con oportunidad la transmite al evento y al compromiso de seguimiento', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING', 'o1'));
    await markEmailSent('e1', '2026-12-28');
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ systemEvent: 'EMAIL_SENT', opportunityId: 'o1' }),
    });
    expect(db.crmCommitment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ opportunityId: 'o1' }) });
  });

  it('una segunda llamada lanza el error y no crea otro compromiso', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING'));
    await markEmailSent('e1', '2026-12-28');
    db.crmEmail.findFirst.mockResolvedValue(email('SENT'));
    await expect(markEmailSent('e1', '2026-12-28')).resolves.toEqual({ ok: false, error: 'El correo ya fue marcado como enviado' });
    expect(db.crmCommitment.create).toHaveBeenCalledTimes(1);
  });

  it('si otra llamada ganó la carrera (count 0) lanza el mismo error y no crea nada', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING'));
    db.crmEmail.updateMany.mockResolvedValue({ count: 0 });
    await expect(markEmailSent('e1', '2026-12-28')).resolves.toEqual({ ok: false, error: 'El correo ya fue marcado como enviado' });
    expect(db.crmCommitment.create).not.toHaveBeenCalled();
    expect(db.crmActivity.create).not.toHaveBeenCalled();
  });

  it('sin fecha de seguimiento no crea compromiso', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING'));
    await markEmailSent('e1', null);
    expect(db.crmActivity.create).toHaveBeenCalledTimes(1);
    expect(db.crmCommitment.create).not.toHaveBeenCalled();
  });
});

describe('registerEmailReply', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmEmail.updateMany.mockResolvedValue({ count: 1 });
  });

  it('pasa a REPLIED, registra el evento y completa los compromisos del correo', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('SENT'));
    await registerEmailReply('e1', 'Piden cotización');
    expect(db.crmEmail.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'e1', companyId: 'c1', status: 'SENT' },
        data: expect.objectContaining({ status: 'REPLIED', replySummary: 'Piden cotización' }),
      })
    );
    expect(db.crmActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        systemEvent: 'EMAIL_REPLIED',
        summary: 'Respondieron: Propuesta',
        agreements: 'Piden cotización',
      }),
    });
    expect(db.crmCommitment.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', emailId: 'e1', status: 'PENDING' },
      data: expect.objectContaining({ status: 'DONE', completedAt: expect.any(Date) }),
    });
  });

  it('rechaza un correo que no está enviado', async () => {
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING'));
    await expect(registerEmailReply('e1', null)).resolves.toEqual({ ok: false, error: 'Solo se puede registrar la respuesta de un correo enviado' });
    expect(db.crmCommitment.updateMany).not.toHaveBeenCalled();
  });
});

describe('updateEmail: oportunidad', () => {
  const OPP = '5b0f6c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e';
  const input = { subject: 'Propuesta', body: 'Hola' };
  beforeEach(() => {
    vi.clearAllMocks();
    db.crmEmail.findFirst.mockResolvedValue(email('PENDING', OPP));
    db.crmEmail.updateMany.mockResolvedValue({ count: 1 });
  });

  it('sin opportunityId no toca la columna', async () => {
    await updateEmail('e1', input);
    const { data } = (db.crmEmail.updateMany.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(data).not.toHaveProperty('opportunityId');
    expect(db.crmOpportunity.findFirst).not.toHaveBeenCalled();
  });

  it("con '' la desvincula", async () => {
    await updateEmail('e1', { ...input, opportunityId: '' });
    expect(db.crmEmail.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ opportunityId: null }) }));
  });

  it('con una oportunidad de otro lead rechaza y no escribe', async () => {
    db.crmOpportunity.findFirst.mockResolvedValue({ leadId: 'l2', contractorId: null });
    await expect(updateEmail('e1', { ...input, opportunityId: OPP })).resolves.toEqual({ ok: false, error: 'La oportunidad no es de esta empresa' });
    expect(db.crmEmail.updateMany).not.toHaveBeenCalled();
  });
});
