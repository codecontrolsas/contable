import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const checkPermission = vi.fn();
const findFirst = vi.fn();
const createClient = vi.fn();
const logger = { error: vi.fn() };

vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { contractor: { findFirst } } }));
vi.mock('@/modules/commercial/features/clients/list/actions.server', () => ({ createClient }));

const { createCustomerFromReading } = await import('./customer-actions.server');

const input = { name: 'Cliente SA', taxId: '30546689979', taxCondition: 'RESPONSABLE_INSCRIPTO' } as const;

beforeEach(() => {
  vi.clearAllMocks();
  findFirst.mockResolvedValue(null);
  createClient.mockResolvedValue({ id: 'c1' });
});

describe('createCustomerFromReading', () => {
  it('sin permiso no toca prisma', async () => {
    checkPermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(createCustomerFromReading(input)).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.clients', 'create', { redirect: true });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('devuelve el cliente que ya tiene ese CUIT, aunque esté guardado con guiones', async () => {
    const saved = { id: 'c9', name: 'Otro nombre', taxId: '30-54668997-9', email: null };
    findFirst.mockResolvedValueOnce(saved);
    expect(await createCustomerFromReading(input)).toEqual({ ok: true, data: saved });
    expect(findFirst.mock.calls[0][0].where).toEqual({
      companyId: 'company-1',
      taxId: { in: ['30546689979', '30-54668997-9'] },
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rechaza un CUIT con verificador inválido', async () => {
    expect(await createCustomerFromReading({ ...input, taxId: '30546689970' })).toMatchObject({ ok: false });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('avisa si el nombre ya lo usa otro cliente', async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'c2' });
    expect(await createCustomerFromReading(input)).toEqual({
      ok: false,
      error: 'Ya existe un cliente llamado Cliente SA',
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('da de alta con el CUIT solo con dígitos y la condición', async () => {
    expect(await createCustomerFromReading({ ...input, taxId: '30-54668997-9' })).toEqual({
      ok: true,
      data: { id: 'c1', name: 'Cliente SA', taxId: '30546689979', email: null },
    });
    expect(createClient).toHaveBeenCalledWith({
      name: 'Cliente SA',
      taxId: '30546689979',
      taxCondition: 'RESPONSABLE_INSCRIPTO',
    });
  });

  it('un error inesperado se reemplaza por un mensaje genérico', async () => {
    createClient.mockRejectedValue(new Error('boom'));
    expect(await createCustomerFromReading(input)).toEqual({
      ok: false,
      error: 'No se pudo crear el cliente. Probá de nuevo.',
    });
  });
});
