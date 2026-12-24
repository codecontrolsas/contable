import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  contact: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(async () => ({ id: 'new' })),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  lead: { findFirst: vi.fn() },
  contractor: { findFirst: vi.fn() },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'c1') }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
const { checkPermission } = await import('@/shared/lib/permissions');
const { getEntityContacts, addEntityContact, updateEntityContact, setPrimaryContact, unlinkEntityContact } =
  await import('./actions.server');

const lead = { kind: 'lead', id: 'l1' } as const;
const owned = { id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: false };

describe('contactos de una empresa', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(db));
    db.contact.create.mockResolvedValue({ id: 'new' });
    db.lead.findFirst.mockResolvedValue({ id: 'l1', convertedToClientId: null });
  });

  it('getEntityContacts lista solo activos con el principal primero', async () => {
    db.contact.findMany.mockResolvedValue([]);
    await getEntityContacts(lead);
    expect(checkPermission).toHaveBeenCalledWith('commercial.contacts', 'view', expect.anything());
    expect(db.contact.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'c1', isActive: true, leadId: 'l1' },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      })
    );
  });

  it('addEntityContact en una empresa sin contactos lo crea como principal', async () => {
    db.contact.count.mockResolvedValue(0);
    await addEntityContact(lead, { firstName: 'Ana', lastName: 'Paz' });
    expect(db.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ companyId: 'c1', leadId: 'l1', isPrimary: true }) })
    );
    expect(db.contact.updateMany).not.toHaveBeenCalled();
  });

  it('addEntityContact con isPrimary desmarca a los demás', async () => {
    db.contact.count.mockResolvedValue(2);
    await addEntityContact(lead, { firstName: 'Ana', lastName: 'Paz', isPrimary: true });
    expect(db.contact.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', isActive: true, leadId: 'l1', isPrimary: true },
      data: { isPrimary: false },
    });
    expect(db.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isPrimary: true }) })
    );
  });

  it('addEntityContact sin pedirlo, con contactos previos, no es principal', async () => {
    db.contact.count.mockResolvedValue(1);
    await addEntityContact(lead, { firstName: 'Ana', lastName: 'Paz' });
    expect(db.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isPrimary: false }) })
    );
  });

  it('updateEntityContact exige que el contacto sea de la empresa', async () => {
    db.contact.findFirst.mockResolvedValue(null);
    await expect(updateEntityContact('x', { firstName: 'Ana', lastName: 'Paz' })).resolves.toEqual({ ok: false, error: 'Contacto no encontrado' });
    expect(db.contact.update).not.toHaveBeenCalled();
  });

  it('updateEntityContact con campos vacíos los guarda como null', async () => {
    db.contact.findFirst.mockResolvedValue(owned);
    await updateEntityContact('ct1', { firstName: 'Ana', lastName: 'Paz', email: '', phone: '', position: '' });
    expect(db.contact.update).toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { firstName: 'Ana', lastName: 'Paz', email: null, phone: null, position: null },
    });
  });

  it('setPrimaryContact desmarca los demás de la misma empresa y marca el elegido', async () => {
    db.contact.findFirst.mockResolvedValue(owned);
    await setPrimaryContact('ct1');
    expect(checkPermission).toHaveBeenCalledWith('commercial.contacts', 'update', expect.anything());
    expect(db.contact.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', isActive: true, leadId: 'l1', id: { not: 'ct1' } },
      data: { isPrimary: false },
    });
    expect(db.contact.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ct1' }, data: { isPrimary: true } })
    );
  });

  it('unlinkEntityContact sobre el principal promueve al más antiguo que queda', async () => {
    db.contact.findFirst
      .mockResolvedValueOnce({ ...owned, isPrimary: true })
      .mockResolvedValueOnce({ id: 'ct2' });
    await unlinkEntityContact('ct1');
    expect(db.contact.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ct1' }, data: { leadId: null, contractorId: null, isPrimary: false } })
    );
    expect(db.contact.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { companyId: 'c1', isActive: true, leadId: 'l1', id: { not: 'ct1' } },
        orderBy: { createdAt: 'asc' },
      })
    );
    expect(db.contact.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ct2' }, data: { isPrimary: true } })
    );
  });

  it('unlinkEntityContact sobre un no principal no promueve a nadie', async () => {
    db.contact.findFirst.mockResolvedValue(owned);
    await unlinkEntityContact('ct1');
    expect(db.contact.update).toHaveBeenCalledTimes(1);
  });
});
