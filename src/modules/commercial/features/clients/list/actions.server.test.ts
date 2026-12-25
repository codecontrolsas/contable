import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const createContractor = vi.fn();
const contractorFindFirst = vi.fn();
const contractorUpdate = vi.fn(async () => ({ id: 'client-1' }));
const contact = { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), count: vi.fn(), create: vi.fn() };
const db = {
  contractor: { create: createContractor, findFirst: contractorFindFirst, update: contractorUpdate },
  contact,
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
};
const logger = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/components/common/DataTable/helpers', () => ({ buildFiltersWhere: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));

const { createClient, updateClient } = await import('./actions.server');

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(db));
  contractorUpdate.mockResolvedValue({ id: 'client-1' });
});

describe('createClient', () => {
  it('si falla, el log no trae el nombre ni el CUIT del cliente', async () => {
    createContractor.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed: Acme SA 30546689979'), { code: 'P2002' })
    );
    await expect(
      createClient({ name: 'Acme SA', taxId: '30546689979', taxCondition: 'RESPONSABLE_INSCRIPTO' })
    ).rejects.toThrow('Error al crear el cliente');
    expect(logger.error).toHaveBeenCalledWith('Error creating client', {
      data: { companyId: 'company-1', error: { name: 'Error', code: 'P2002' } },
    });
    const logged = JSON.stringify(logger.error.mock.calls);
    expect(logged).not.toContain('Acme');
    expect(logged).not.toContain('30546689979');
  });

  it('sin error crea el cliente y devuelve su id', async () => {
    createContractor.mockResolvedValue({ id: 'client-1' });
    await expect(createClient({ name: 'Acme SA', taxId: '', taxCondition: 'MONOTRIBUTISTA' })).resolves.toEqual({
      id: 'client-1',
    });
    expect(logger.error).not.toHaveBeenCalled();
  });
});

describe('clientes: sitio web', () => {
  it('se normaliza al crear y se rechaza si no es válido', async () => {
    createContractor.mockResolvedValue({ id: 'client-1' });
    await createClient({ name: 'Acme', website: 'acme.com' });
    expect(createContractor).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ website: 'https://acme.com' }) })
    );
    await expect(createClient({ name: 'Acme', website: 'acme' })).rejects.toThrow('Sitio web inválido');
  });

  it('updateClient lo guarda y lo borra si queda vacío', async () => {
    contractorFindFirst.mockResolvedValue({ id: 'client-1', contacts: [] });
    await updateClient('client-1', { name: 'Acme', website: 'http://acme.com' });
    await updateClient('client-1', { name: 'Acme' });
    expect(contractorUpdate).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: expect.objectContaining({ website: 'http://acme.com' }) }));
    expect(contractorUpdate).toHaveBeenNthCalledWith(2, expect.objectContaining({ data: expect.objectContaining({ website: null }) }));
  });
});

describe('clientes: contacto principal', () => {
  const owned = (id: string, isPrimary: boolean) => ({ id, leadId: null, contractorId: 'client-1', isPrimary });

  it('updateClient con unlinkContact promueve al contacto más antiguo que queda', async () => {
    contractorFindFirst.mockResolvedValue({ id: 'client-1', contacts: [{ id: 'ct1' }] });
    contact.findFirst.mockResolvedValueOnce(owned('ct1', true)).mockResolvedValueOnce({ id: 'ct2' });
    await updateClient('client-1', { name: 'Acme', unlinkContact: true });
    expect(contact.update).toHaveBeenCalledWith({
      where: { id: 'ct1' },
      data: { leadId: null, contractorId: null, isPrimary: false },
    });
    expect(contact.update).toHaveBeenCalledWith({ where: { id: 'ct2' }, data: { isPrimary: true } });
  });

  it('updateClient rechaza un contactId de otra empresa', async () => {
    contractorFindFirst.mockResolvedValue({ id: 'client-1', contacts: [] });
    contact.findFirst.mockResolvedValue(null);
    await expect(updateClient('client-1', { name: 'Acme', contactId: 'ajeno' })).rejects.toThrow('Contacto no encontrado');
    expect(contact.update).not.toHaveBeenCalled();
  });

  it('createClient rechaza un contactId de otra empresa', async () => {
    createContractor.mockResolvedValue({ id: 'client-1' });
    contact.findFirst.mockResolvedValue(null);
    await expect(createClient({ name: 'Acme', contactId: 'ajeno' })).rejects.toThrow('Contacto no encontrado');
  });

  it('createClient con contactId lo vincula como principal', async () => {
    createContractor.mockResolvedValue({ id: 'client-1' });
    contact.findFirst.mockResolvedValue({ id: 'ct9', leadId: null, contractorId: null, isPrimary: false });
    contact.count.mockResolvedValue(0);
    await createClient({ name: 'Acme', contactId: 'ct9' });
    expect(contact.update).toHaveBeenLastCalledWith({ where: { id: 'ct9' }, data: { isPrimary: true } });
  });
});
