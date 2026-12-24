import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  contact: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
  },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/components/common/DataTable/helpers', () => ({ buildFiltersWhere: vi.fn() }));

const { createContact, updateContact } = await import('./actions.server');

const base = { firstName: 'Ana', lastName: 'Paz' };

describe('contactos: vínculo con lead o cliente', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(db));
    db.contact.create.mockResolvedValue({ id: 'new' });
  });

  it('createContact sin vínculo no es principal', async () => {
    await createContact(base);
    expect(db.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ leadId: null, contractorId: null, isPrimary: false }) }),
    );
    expect(db.contact.update).not.toHaveBeenCalled();
  });

  it('createContact vinculado a un lead sin principal queda como principal', async () => {
    db.contact.count.mockResolvedValue(0);
    await createContact({ ...base, leadId: 'l1' });
    expect(db.contact.count).toHaveBeenCalledWith({
      where: { companyId: 'c1', isActive: true, leadId: 'l1', isPrimary: true },
    });
    expect(db.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ leadId: 'l1', isPrimary: true }) }),
    );
  });

  it('createContact vinculado a un lead que ya tiene principal no lo es', async () => {
    db.contact.count.mockResolvedValue(1);
    await createContact({ ...base, leadId: 'l1' });
    expect(db.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ leadId: 'l1', isPrimary: false }) }),
    );
  });

  it('updateContact que mueve un contacto principal a otro lead lo resetea y promueve en el origen', async () => {
    db.contact.findFirst
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: true }) // existing
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: true }) // helper
      .mockResolvedValueOnce({ id: 'ct2' }); // reemplazo en l1
    db.contact.count.mockResolvedValue(0);
    await updateContact('ct1', { ...base, leadId: 'l2' });
    expect(db.contact.update).toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { leadId: 'l2', contractorId: null, isPrimary: false },
    });
    expect(db.contact.update).toHaveBeenCalledWith({ where: { id: 'ct2' }, data: { isPrimary: true } });
    expect(db.contact.update).toHaveBeenLastCalledWith({ where: { id: 'ct1' }, data: expect.anything() });
    expect(db.contact.update).toHaveBeenLastCalledWith({ where: { id: 'ct1' }, data: { isPrimary: true } });
  });

  it('updateContact que lo mueve a un lead con principal queda sin serlo', async () => {
    db.contact.findFirst
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: false })
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: false });
    db.contact.count.mockResolvedValue(1);
    await updateContact('ct1', { ...base, leadId: 'l2' });
    expect(db.contact.update).not.toHaveBeenCalledWith({ where: { id: 'ct1' }, data: { isPrimary: true } });
  });

  it('updateContact que lo desvincula lo deja sin principal y promueve al siguiente', async () => {
    db.contact.findFirst
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: true })
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: true })
      .mockResolvedValueOnce({ id: 'ct2' });
    await updateContact('ct1', { ...base });
    expect(db.contact.update).toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { leadId: null, contractorId: null, isPrimary: false },
    });
    expect(db.contact.update).toHaveBeenCalledWith({ where: { id: 'ct2' }, data: { isPrimary: true } });
  });

  it('updateContact sin cambiar el vínculo no toca isPrimary', async () => {
    db.contact.findFirst.mockResolvedValue({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: true });
    await updateContact('ct1', { ...base, leadId: 'l1' });
    expect(db.contact.update).toHaveBeenCalledTimes(1);
    const data = db.contact.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('isPrimary');
    expect(data).toEqual(expect.objectContaining({ leadId: 'l1', contractorId: null }));
  });

  it('updateContact de otra empresa se rechaza', async () => {
    db.contact.findFirst.mockResolvedValue(null);
    await expect(updateContact('x', base)).rejects.toThrow('Contacto no encontrado');
  });
});
