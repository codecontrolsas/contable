import { beforeEach, describe, expect, it, vi } from 'vitest';

const qr = vi.hoisted(() => ({
  buildArcaQrUrl: vi.fn((input: { cuit: string }) => `https://www.afip.gob.ar/fe/qr/?cuit=${input.cuit}`),
}));
vi.mock('@/shared/lib/arca/qr', () => qr);

const { mapInvoiceDataForPDF } = await import('./data-mapper');

type InvoiceArg = Parameters<typeof mapInvoiceDataForPDF>[0];

const invoice = (overrides: Partial<InvoiceArg> = {}): InvoiceArg => ({
  id: 'inv-1',
  voucherType: 'FACTURA_A',
  number: 8,
  fullNumber: '0002-00000008',
  issueDate: new Date(2026, 11, 22, 12),
  dueDate: null,
  subtotal: 100,
  vatAmount: 21,
  otherTaxes: 0,
  total: 121,
  notes: null,
  cae: '75123456789012',
  caeExpiryDate: new Date(2027, 0, 1),
  arcaEnvironment: 'PRODUCCION',
  pointOfSale: { number: 2, name: 'PV 2' },
  customer: { name: 'Cliente', taxId: '30-71234567-8', taxCondition: 'RESPONSABLE_INSCRIPTO', email: null, phone: null, address: null },
  lines: [],
  ...overrides,
});
const company = { name: 'Empresa', taxId: '20-12345678-6', taxStatus: 'RESPONSABLE_INSCRIPTO', address: null, phone: null, email: null };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('mapInvoiceDataForPDF: CAE de homologación', () => {
  it('no genera QR y marca el comprobante como de homologación', async () => {
    const data = await mapInvoiceDataForPDF(invoice({ arcaEnvironment: 'HOMOLOGACION' }), company);

    expect(data.invoice.qrDataUrl).toBeUndefined();
    expect(data.invoice.arcaHomologation).toBe(true);
    expect(qr.buildArcaQrUrl).not.toHaveBeenCalled();
  });

  it('producción o CAE cargado a mano (sin ambiente) → QR y leyenda normal', async () => {
    for (const arcaEnvironment of ['PRODUCCION', null]) {
      const data = await mapInvoiceDataForPDF(invoice({ arcaEnvironment }), company);
      expect(data.invoice.qrDataUrl).toMatch(/^data:image\/png;base64,/);
      expect(data.invoice.arcaHomologation).toBe(false);
    }
  });
});

describe('mapInvoiceDataForPDF: datos del QR', () => {
  it('usa el CUIT emisor y el documento del receptor de la autorización, no los datos actuales', async () => {
    await mapInvoiceDataForPDF(invoice(), company, undefined, undefined, {
      cuit: '20999999995',
      doc: { docTipo: 80, docNro: 30500123457 },
    });

    expect(qr.buildArcaQrUrl).toHaveBeenCalledWith(
      expect.objectContaining({ cuit: '20999999995', docTipo: 80, docNro: 30500123457 }),
    );
  });

  it('sin datos de la autorización: CUIT de la empresa y documento del cliente', async () => {
    await mapInvoiceDataForPDF(invoice(), company);

    expect(qr.buildArcaQrUrl).toHaveBeenCalledWith(
      expect.objectContaining({ cuit: '20123456786', docTipo: 80, docNro: 30712345678 }),
    );
  });

  it('el CUIT de la empresa tiene que tener 11 dígitos; si no, no hay QR', async () => {
    const data = await mapInvoiceDataForPDF(invoice(), { ...company, taxId: '20-1234' });

    expect(data.invoice.qrDataUrl).toBeUndefined();
  });

  it('cliente sin documento válido → 99/0', async () => {
    await mapInvoiceDataForPDF(invoice({ customer: { ...invoice().customer, taxId: null } }), company);

    expect(qr.buildArcaQrUrl).toHaveBeenCalledWith(expect.objectContaining({ docTipo: 99, docNro: 0 }));
  });
});
