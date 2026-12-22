import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Autorización real (arca-authorization.server) con el servicio de ARCA falso
const arca = vi.hoisted(() => ({
  createArcaClient: vi.fn(),
  getLastAuthorized: vi.fn(),
  getVoucherInfo: vi.fn(),
  authorizeVoucher: vi.fn(),
  logArcaRequest: vi.fn(),
}));
vi.mock('@/shared/lib/arca', () => ({
  ...arca,
  ArcaNotConfiguredError: class ArcaNotConfiguredError extends Error {},
}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/accounting/features/integrations/commercial', () => ({
  createJournalEntryForSalesInvoice: vi.fn(async () => null),
}));

const note = (id: string, originalCae: string | null) => ({
  id,
  companyId: 'company-1',
  voucherType: 'NOTA_DEBITO_A',
  fullNumber: '0003-BORRADOR',
  issueDate: new Date(),
  dueDate: null,
  netTaxed: 100,
  netNonTaxed: 0,
  netExempt: 0,
  vatAmount: 21,
  total: 121,
  pointOfSale: { number: 3 },
  customer: { taxId: '30-71234567-8', taxCondition: 'RESPONSABLE_INSCRIPTO' },
  lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, product: { type: 'SERVICE' } }],
  perceptions: [],
  originalInvoice: {
    voucherType: 'FACTURA_A',
    number: 10,
    fullNumber: '0003-00000010',
    issueDate: new Date(),
    cae: originalCae,
    pointOfSale: { number: 3, afipEnabled: true },
  },
});

const notes: Record<string, ReturnType<typeof note>> = {
  'nd-1': note('nd-1', '70000000000001'),
  'nd-2': note('nd-2', null), // la factura original no tiene CAE: inválida
};

const tx = {
  $executeRaw: vi.fn(async () => 1),
  arcaRequest: { findFirst: vi.fn(async () => null) },
  arcaCredential: { findFirst: vi.fn(async () => ({ cuit: '20-12345678-6' })) },
  salesInvoice: {
    findFirst: vi.fn(async () => null),
    update: vi.fn(async () => ({})),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => ({ ...notes[where.id], fullNumber: '0003-00000011' })),
  },
};

const { authorizeExchangeDifferenceDocuments } = await import('./exchange-difference-document');
type Tx = Parameters<typeof authorizeExchangeDifferenceDocuments>[0];

const pending = (documentId: string) => ({
  companyId: 'company-1',
  documentId,
  pointOfSaleId: 'pos-3',
  pointOfSaleNumber: 3,
  voucherType: 'NOTA_DEBITO_A' as const,
});

beforeEach(() => {
  vi.clearAllMocks();
  arca.createArcaClient.mockResolvedValue({});
  arca.getLastAuthorized.mockResolvedValue(10);
  arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });
});

describe('authorizeExchangeDifferenceDocuments', () => {
  it('dos notas, la segunda inválida → no se autoriza ninguna', async () => {
    await expect(
      authorizeExchangeDifferenceDocuments(tx as unknown as Tx, [pending('nd-1'), pending('nd-2')]),
    ).rejects.toThrow('La factura original 0003-00000010 no tiene CAE');
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();
    expect(arca.getLastAuthorized).not.toHaveBeenCalled();
  });

  it('todas válidas → autoriza cada una', async () => {
    const result = await authorizeExchangeDifferenceDocuments(tx as unknown as Tx, [pending('nd-1')]);

    expect(arca.authorizeVoucher).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ documentId: 'nd-1', fullNumber: '0003-00000011', cae: '75123456789012' }]);
  });
});
