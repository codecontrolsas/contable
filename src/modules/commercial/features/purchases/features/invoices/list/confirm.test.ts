import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUniqueInvoice = vi.fn();
const updateInvoice = vi.fn();
const findSettings = vi.fn();
const revalidatePath = vi.fn();
const txErrors: unknown[] = [];

const tx = {
  purchaseInvoice: { update: updateInvoice, findUnique: findUniqueInvoice },
  accountingSettings: { findUnique: findSettings },
  fiscalYear: { findFirst: vi.fn(async () => null) },
  accountingPeriod: { findFirst: vi.fn(async () => null) },
  journalEntry: { create: vi.fn(async () => ({ id: 'entry-1' })) },
  $queryRaw: vi.fn(async () => [{ last_entry_number: 1 }]),
};

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/modules/commercial/shared/credit-note-compensation', () => ({ applyPurchaseCreditNote: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    purchaseInvoice: { findUnique: findUniqueInvoice },
    receivingNote: { count: vi.fn(async () => 0) },
    // Registra si el callback de la transacción termina con error (Prisma hace rollback)
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => {
      try {
        return await fn(tx);
      } catch (error) {
        txErrors.push(error);
        throw error;
      }
    }),
  },
}));

const { confirmPurchaseInvoice } = await import('./actions.server');

const baseSettings = {
  payablesAccountId: 'acc-proveedores',
  purchasesAccountId: 'acc-compras',
  vatCreditAccountId: 'acc-iva-cf',
  perceptionIibbSufferedAccountId: null,
  vatAccounts: [],
  lockedUntilDate: null,
};

const draft = {
  id: 'inv-1',
  companyId: 'company-1',
  status: 'DRAFT',
  voucherType: 'FACTURA_A',
  fullNumber: '0001-00000123',
  supplierId: 'prov-1',
  purchaseOrderId: null,
  issueDate: new Date('2026-12-01T12:00:00Z'),
  lines: [],
};

const entryInvoice = {
  supplierId: 'prov-1',
  fullNumber: '0001-00000123',
  voucherType: 'FACTURA_A',
  issueDate: new Date('2026-12-01T12:00:00Z'),
  subtotal: 1000,
  vatAmount: 210,
  otherTaxes: 30,
  total: 1240,
  supplier: { businessName: 'Proveedor SA' },
  lines: [{ lineType: 'TAXED', vatRate: 21, vatAmount: 210, subtotal: 1000 }],
  perceptions: [{ type: 'IIBB', amount: 30, jurisdiction: null }],
};

describe('confirmPurchaseInvoice y el asiento contable', () => {
  beforeEach(() => {
    txErrors.length = 0;
    revalidatePath.mockReset();
    updateInvoice.mockReset().mockResolvedValue({ id: 'inv-1', voucherType: 'FACTURA_A' });
    findSettings.mockReset().mockResolvedValue(baseSettings);
    // 1ª llamada: la acción lee la factura; después, el asiento lee la misma con importes
    findUniqueInvoice.mockReset().mockImplementation(async (args: { select?: unknown }) =>
      args.select ? entryInvoice : draft
    );
  });

  it('sin cuenta de percepción IIBB devuelve el error, hace rollback y no revalida', async () => {
    const result = await confirmPurchaseInvoice('inv-1');

    expect(result).toEqual({
      success: false,
      error: 'Configurá la cuenta de percepciones de IIBB sufridas antes de confirmar esta factura',
    });
    // El error salió del callback de la transacción: Prisma deshace el estado CONFIRMED
    expect(txErrors).toHaveLength(1);
    expect(txErrors[0]).toBeInstanceOf(Error);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('un error de asiento no relacionado sigue confirmando la factura', async () => {
    findSettings.mockResolvedValue(null); // "No se encontró configuración contable"
    const result = await confirmPurchaseInvoice('inv-1');

    expect(result).toMatchObject({ success: true, id: 'inv-1' });
    expect(txErrors).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalled();
  });
});
