import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkPermission: vi.fn(),
  getCurrentUserId: vi.fn(),
  bankAccountFindFirst: vi.fn(),
}));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: mocks.checkPermission }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: mocks.getCurrentUserId }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn().mockResolvedValue('company-1') }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { bankAccount: { findFirst: mocks.bankAccountFindFirst } },
}));
vi.mock('@/shared/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { importBankMovementsFromExcel } from './import-export.server';

describe('importBankMovementsFromExcel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('importar movimientos verifica el permiso de crear', async () => {
    mocks.checkPermission.mockRejectedValue(new Error('sin permiso'));

    await expect(importBankMovementsFromExcel('bank-1', [1, 2, 3])).rejects.toThrow('sin permiso');

    expect(mocks.checkPermission).toHaveBeenCalledWith('commercial.treasury.bank-accounts', 'create', {
      redirect: true,
    });
    expect(mocks.getCurrentUserId).not.toHaveBeenCalled();
    expect(mocks.bankAccountFindFirst).not.toHaveBeenCalled();
  });
});
