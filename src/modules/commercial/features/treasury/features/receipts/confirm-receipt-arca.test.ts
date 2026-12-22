import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ findFirstReceipt: vi.fn(), transaction: vi.fn() }));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { receipt: { findFirst: mocks.findFirstReceipt }, $transaction: mocks.transaction },
}));
vi.mock('@/shared/lib/arca', () => ({
  ArcaNotConfiguredError: class ArcaNotConfiguredError extends Error {},
}));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForReceipt: vi.fn(),
  reverseJournalEntryForDocument: vi.fn(),
}));

import { ArcaCommunicationError, ArcaRejectedError } from '@/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server';
import { confirmReceipt } from './actions.server';

describe('confirmReceipt: errores de ARCA', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirstReceipt.mockResolvedValue({ id: 'r-1', fullNumber: '0001-00000001', items: [] });
  });

  it('devuelve el rechazo de ARCA con sus observaciones en vez de tirarlo', async () => {
    mocks.transaction.mockRejectedValue(new ArcaRejectedError(['Obs 1'], ['Error 10016']));

    const result = await confirmReceipt('r-1');

    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining('ARCA rechazó el comprobante'),
      arca: { observations: ['Obs 1'], errors: ['Error 10016'] },
    });
  });

  it('devuelve los errores de comunicación sin detalle de ARCA', async () => {
    mocks.transaction.mockRejectedValue(new ArcaCommunicationError(new Error('timeout')));

    const result = await confirmReceipt('r-1');

    expect(result).toMatchObject({ success: false, error: expect.stringContaining('ARCA') });
    expect(result).not.toHaveProperty('arca');
  });

  it('los errores que no son de ARCA se siguen tirando', async () => {
    mocks.transaction.mockRejectedValue(new Error('El período está cerrado'));

    await expect(confirmReceipt('r-1')).rejects.toThrow('El período está cerrado');
  });

  it('devuelve success cuando confirma', async () => {
    mocks.transaction.mockResolvedValue(undefined);

    expect(await confirmReceipt('r-1')).toEqual({ success: true });
  });
});
