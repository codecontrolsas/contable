import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const tx = {
  contact: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
};
const db = tx as unknown as Parameters<
  typeof import('./contact-link.server').linkContactToOwner
>[0];

const { linkContactToOwner, unlinkContactFromOwner, promoteOldestContact } =
  await import('./contact-link.server');

describe('vínculo de contactos con lead o cliente', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('linkContactToOwner rechaza un contacto de otra empresa', async () => {
    tx.contact.findFirst.mockResolvedValue(null);
    await expect(
      linkContactToOwner(db, {
        companyId: 'c1',
        contactId: 'x',
        owner: { leadId: 'l1' },
        primary: 'ifNone',
      })
    ).rejects.toThrow('Contacto no encontrado');
    expect(tx.contact.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'x', companyId: 'c1', isActive: true } })
    );
    expect(tx.contact.update).not.toHaveBeenCalled();
  });

  it('al mover un contacto lo deja sin principal y lo marca solo si la empresa destino no tiene otro', async () => {
    tx.contact.findFirst.mockResolvedValue({
      id: 'ct1',
      leadId: 'l1',
      contractorId: null,
      isPrimary: false,
    });
    tx.contact.count.mockResolvedValue(0);
    await linkContactToOwner(db, {
      companyId: 'c1',
      contactId: 'ct1',
      owner: { leadId: 'l2' },
      primary: 'ifNone',
    });
    expect(tx.contact.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'ct1' },
      data: { leadId: 'l2', contractorId: null, isPrimary: false },
    });
    expect(tx.contact.count).toHaveBeenCalledWith({
      where: { companyId: 'c1', isActive: true, leadId: 'l2', isPrimary: true, id: { not: 'ct1' } },
    });
    expect(tx.contact.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'ct1' },
      data: { isPrimary: true },
    });
  });

  it('si la empresa destino ya tiene principal, el contacto movido no lo es', async () => {
    tx.contact.findFirst.mockResolvedValue({
      id: 'ct1',
      leadId: 'l1',
      contractorId: null,
      isPrimary: true,
    });
    tx.contact.count.mockResolvedValue(1);
    tx.contact.findFirst.mockResolvedValueOnce({
      id: 'ct1',
      leadId: 'l1',
      contractorId: null,
      isPrimary: true,
    });
    tx.contact.findFirst.mockResolvedValueOnce({ id: 'old2' }); // reemplazo en la empresa de origen
    await linkContactToOwner(db, {
      companyId: 'c1',
      contactId: 'ct1',
      owner: { leadId: 'l2' },
      primary: 'ifNone',
    });
    expect(tx.contact.update).toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { leadId: 'l2', contractorId: null, isPrimary: false },
    });
    expect(tx.contact.update).not.toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { isPrimary: true },
    });
    // era principal en l1: el más antiguo que queda lo reemplaza
    expect(tx.contact.update).toHaveBeenCalledWith({
      where: { id: 'old2' },
      data: { isPrimary: true },
    });
  });

  it('con primary force desmarca a los demás de la empresa y marca el elegido', async () => {
    tx.contact.findFirst.mockResolvedValue({
      id: 'ct1',
      leadId: null,
      contractorId: null,
      isPrimary: false,
    });
    await linkContactToOwner(db, {
      companyId: 'c1',
      contactId: 'ct1',
      owner: { contractorId: 'k1' },
      primary: 'force',
    });
    expect(tx.contact.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', isActive: true, contractorId: 'k1', id: { not: 'ct1' } },
      data: { isPrimary: false },
    });
    expect(tx.contact.update).toHaveBeenLastCalledWith({
      where: { id: 'ct1' },
      data: { isPrimary: true },
    });
  });

  it('unlinkContactFromOwner sobre el principal promueve al más antiguo', async () => {
    tx.contact.findFirst
      .mockResolvedValueOnce({ id: 'ct1', leadId: 'l1', contractorId: null, isPrimary: true })
      .mockResolvedValueOnce({ id: 'ct2' });
    await unlinkContactFromOwner(db, { companyId: 'c1', contactId: 'ct1' });
    expect(tx.contact.update).toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { leadId: null, contractorId: null, isPrimary: false },
    });
    expect(tx.contact.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { companyId: 'c1', isActive: true, leadId: 'l1', id: { not: 'ct1' } },
        orderBy: { createdAt: 'asc' },
      })
    );
    expect(tx.contact.update).toHaveBeenCalledWith({
      where: { id: 'ct2' },
      data: { isPrimary: true },
    });
  });

  it('unlinkContactFromOwner sobre un no principal no promueve a nadie', async () => {
    tx.contact.findFirst.mockResolvedValue({
      id: 'ct1',
      leadId: 'l1',
      contractorId: null,
      isPrimary: false,
    });
    await unlinkContactFromOwner(db, { companyId: 'c1', contactId: 'ct1' });
    expect(tx.contact.update).toHaveBeenCalledTimes(1);
  });

  it('promoteOldestContact no hace nada si no quedan contactos', async () => {
    tx.contact.findFirst.mockResolvedValue(null);
    await promoteOldestContact(db, { companyId: 'c1', owner: { leadId: 'l1' }, excludeId: 'ct1' });
    expect(tx.contact.update).not.toHaveBeenCalled();
  });
});
