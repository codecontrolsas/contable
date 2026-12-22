import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const createContractor = vi.fn();
const logger = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/components/common/DataTable/helpers', () => ({ buildFiltersWhere: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { contractor: { create: createContractor } } }));

const { createClient } = await import('./actions.server');

beforeEach(() => vi.clearAllMocks());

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
