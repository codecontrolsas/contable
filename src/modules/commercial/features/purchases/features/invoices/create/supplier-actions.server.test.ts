import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkPermission = vi.fn();
const getActiveCompanyId = vi.fn();
const findFirst = vi.fn();
const createSupplier = vi.fn();
const logger = { error: vi.fn() };

vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { supplier: { findFirst } } }));
vi.mock('@/modules/commercial/features/suppliers/features/list/actions.server', () => ({
  createSupplier,
}));

const { createSupplierFromReading } = await import('./supplier-actions.server');

const input = {
  businessName: 'Proveedor de Prueba SA',
  taxId: '30-11111111-8',
  taxCondition: 'RESPONSABLE_INSCRIPTO',
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  getActiveCompanyId.mockResolvedValue('company-1');
  findFirst.mockResolvedValue(null);
  createSupplier.mockImplementation(async (data) => ({
    ...data,
    id: 's1',
    code: 'SUP-001',
    tradeName: null,
    notes: 'interno',
  }));
});

describe('createSupplierFromReading', () => {
  it('pide permiso antes de tocar la base y no crea nada si se lo niegan', async () => {
    checkPermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(createSupplierFromReading(input)).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.suppliers', 'create', {
      redirect: true,
    });
    expect(findFirst).not.toHaveBeenCalled();
    expect(createSupplier).not.toHaveBeenCalled();
  });

  it('crea y devuelve solo lo que usa el selector', async () => {
    expect(await createSupplierFromReading(input)).toEqual({
      ok: true,
      data: { id: 's1', code: 'SUP-001', tradeName: null, ...input },
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { companyId: 'company-1', taxId: { in: ['30111111118', '30-11111111-8'] } },
      select: { status: true },
    });
  });

  it.each([
    ['INACTIVE', 'Ya existe un proveedor con ese CUIT, pero está inactivo. Reactivalo desde Proveedores.'],
    ['BLOCKED', 'Ya existe un proveedor con ese CUIT, pero está bloqueado. Revisalo desde Proveedores.'],
    ['ACTIVE', 'Ya existe un proveedor con ese CUIT. Elegilo en la lista de proveedores.'],
  ])('con un proveedor %s no crea otro y lo explica', async (status, error) => {
    findFirst.mockResolvedValue({ status });
    expect(await createSupplierFromReading(input)).toEqual({ ok: false, error });
    expect(createSupplier).not.toHaveBeenCalled();
  });

  it('rechaza datos inválidos sin crear', async () => {
    const result = await createSupplierFromReading({ ...input, taxId: '123' });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('CUIT') });
    expect(createSupplier).not.toHaveBeenCalled();
  });

  it('un error inesperado no llega al usuario', async () => {
    createSupplier.mockRejectedValue(new Error('detalle interno'));
    expect(await createSupplierFromReading(input)).toEqual({
      ok: false,
      error: 'No se pudo crear el proveedor. Probá de nuevo.',
    });
  });
});
