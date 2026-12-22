import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

const { createJournalEntryForPurchaseInvoice } = await import('./index');

type EntryLine = { accountId: string; debit: unknown; credit: unknown; description: string };

const settings = {
  payablesAccountId: 'acc-proveedores',
  purchasesAccountId: 'acc-compras',
  vatCreditAccountId: 'acc-iva-cf',
  perceptionIvaSufferedAccountId: 'acc-perc-iva',
  perceptionIibbSufferedAccountId: 'acc-perc-iibb',
  vatAccounts: [],
};

const findInvoice = vi.fn();
const findSettings = vi.fn();
const createEntry = vi.fn();

const tx = {
  accountingSettings: { findUnique: findSettings },
  purchaseInvoice: { findUnique: findInvoice },
  fiscalYear: { findFirst: vi.fn(async () => null) },
  accountingPeriod: { findFirst: vi.fn(async () => null) },
  journalEntry: { create: createEntry },
  $queryRaw: vi.fn(async () => [{ last_entry_number: 7 }]),
};

function invoice(overrides: Record<string, unknown> = {}) {
  return {
    supplierId: 'prov-1',
    fullNumber: '0001-00000123',
    voucherType: 'FACTURA_A',
    issueDate: new Date('2026-12-01T12:00:00Z'),
    subtotal: 1000,
    vatAmount: 210,
    otherTaxes: 0,
    total: 1210,
    supplier: { businessName: 'Proveedor SA' },
    lines: [{ lineType: 'TAXED', vatRate: 21, vatAmount: 210, subtotal: 1000 }],
    perceptions: [],
    ...overrides,
  };
}

/** Líneas pasadas a la creación del asiento, con importes como número. */
function entryLines(): { accountId: string; debit: number; credit: number; description: string }[] {
  const { data } = createEntry.mock.calls[0][0];
  return (data.lines.create as EntryLine[]).map((l) => ({
    accountId: l.accountId,
    debit: Number(l.debit),
    credit: Number(l.credit),
    description: l.description,
  }));
}

const sum = (lines: { debit: number; credit: number }[], key: 'debit' | 'credit') =>
  Math.round(lines.reduce((acc, l) => acc + l[key], 0) * 100) / 100;

async function run() {
  return createJournalEntryForPurchaseInvoice('inv-1', 'company-1', tx as never);
}

describe('createJournalEntryForPurchaseInvoice', () => {
  beforeEach(() => {
    findInvoice.mockReset();
    createEntry.mockReset().mockResolvedValue({ id: 'entry-1' });
    findSettings.mockReset().mockImplementation(async () => ({ ...settings, lockedUntilDate: null }));
  });

  it('con percepción municipal de 30 y otherTaxes de 50 balancea y Compras recibe subtotal + 30 + 20', async () => {
    findInvoice.mockResolvedValue(
      invoice({
        otherTaxes: 50,
        total: 1260,
        perceptions: [{ type: 'MUNICIPAL', amount: 30, jurisdiction: 'CABA' }],
      })
    );
    await run();
    const lines = entryLines();

    expect(sum(lines, 'debit')).toBe(sum(lines, 'credit'));
    const purchases = lines.filter((l) => l.accountId === 'acc-compras');
    expect(purchases.map((l) => l.debit)).toEqual([1000, 30, 20]);
    expect(purchases[1].description).toBe('Perc. municipal CABA - 0001-00000123');
    expect(purchases[2].description).toBe('Otros tributos - 0001-00000123');
    expect(lines.find((l) => l.accountId === 'acc-proveedores')).toMatchObject({ credit: 1260 });
  });

  it('percepción IIBB con cuenta configurada va a su cuenta y el asiento balancea', async () => {
    findInvoice.mockResolvedValue(
      invoice({ otherTaxes: 30, total: 1240, perceptions: [{ type: 'IIBB', amount: 30, jurisdiction: null }] })
    );
    await run();
    const lines = entryLines();
    expect(lines.find((l) => l.accountId === 'acc-perc-iibb')).toMatchObject({ debit: 30, credit: 0 });
    expect(sum(lines, 'debit')).toBe(sum(lines, 'credit'));
  });

  it('percepción IIBB sin cuenta configurada rechaza con un mensaje claro', async () => {
    findSettings.mockImplementation(async () => ({
      ...settings,
      perceptionIibbSufferedAccountId: null,
      lockedUntilDate: null,
    }));
    findInvoice.mockResolvedValue(
      invoice({ otherTaxes: 30, total: 1240, perceptions: [{ type: 'IIBB', amount: 30, jurisdiction: null }] })
    );
    await expect(run()).rejects.toThrow(
      'Configurá la cuenta de percepciones de IIBB sufridas antes de confirmar esta factura'
    );
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('percepción IVA sin cuenta configurada rechaza con un mensaje claro', async () => {
    findSettings.mockImplementation(async () => ({
      ...settings,
      perceptionIvaSufferedAccountId: null,
      lockedUntilDate: null,
    }));
    findInvoice.mockResolvedValue(
      invoice({ otherTaxes: 10, total: 1220, perceptions: [{ type: 'IVA', amount: 10, jurisdiction: null }] })
    );
    await expect(run()).rejects.toThrow(
      'Configurá la cuenta de percepciones de IVA sufridas antes de confirmar esta factura'
    );
  });

  it('en una nota de crédito invierte debe y haber de los tributos y balancea', async () => {
    findInvoice.mockResolvedValue(
      invoice({
        voucherType: 'NOTA_CREDITO_A',
        otherTaxes: 50,
        total: 1260,
        perceptions: [{ type: 'MUNICIPAL', amount: 30, jurisdiction: null }],
      })
    );
    await run();
    const lines = entryLines();
    const purchases = lines.filter((l) => l.accountId === 'acc-compras');
    expect(purchases.map((l) => l.credit)).toEqual([1000, 30, 20]);
    expect(purchases.every((l) => l.debit === 0)).toBe(true);
    expect(lines.find((l) => l.accountId === 'acc-proveedores')).toMatchObject({ debit: 1260, credit: 0 });
    expect(sum(lines, 'debit')).toBe(sum(lines, 'credit'));
  });

  it('sin tributos no agrega líneas de más', async () => {
    findInvoice.mockResolvedValue(invoice());
    await run();
    expect(entryLines()).toHaveLength(3);
  });
});
