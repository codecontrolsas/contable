import { beforeEach, describe, expect, it, vi } from 'vitest';

const findFirst = vi.fn();
const create = vi.fn();
const logError = vi.fn();

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: logError, info: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { supplier: { findFirst, create } } }));

const { createSupplier } = await import('./actions.server');

describe('createSupplier', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findFirst.mockResolvedValue(null);
  });

  it('si falla, no registra los datos del proveedor', async () => {
    const error = Object.assign(new Error('Proveedor de Prueba SA'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
    });
    create.mockRejectedValue(error);
    await expect(
      createSupplier({
        businessName: 'Proveedor de Prueba SA',
        taxId: '30-11111111-8',
        taxCondition: 'RESPONSABLE_INSCRIPTO',
      })
    ).rejects.toBe(error);
    expect(logError).toHaveBeenCalledExactlyOnceWith('Error al crear proveedor', {
      data: {
        companyId: 'company-1',
        error: { name: 'PrismaClientKnownRequestError', code: 'P2002' },
      },
    });
  });
});
