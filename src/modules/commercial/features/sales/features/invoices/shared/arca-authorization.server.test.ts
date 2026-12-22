import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const arca = vi.hoisted(() => ({
  createArcaClient: vi.fn(),
  getLastAuthorized: vi.fn(),
  getVoucherInfo: vi.fn(),
  authorizeVoucher: vi.fn(),
  logArcaRequest: vi.fn(),
}));
const calls = vi.hoisted(() => [] as string[]);

vi.mock('@/shared/lib/arca', () => ({
  ...arca,
  ArcaNotConfiguredError: class ArcaNotConfiguredError extends Error {},
}));

const tx = {
  $executeRaw: vi.fn(),
  arcaRequest: { findFirst: vi.fn() },
  arcaCredential: { findFirst: vi.fn() },
  salesInvoice: { findFirst: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
};

const {
  ArcaRejectedError,
  arcaFailure,
  authorizeReservedInvoice,
  reserveArcaNumber,
} = await import('./arca-authorization.server');

type Tx = Parameters<typeof reserveArcaNumber>[0];
const fakeTx = tx as unknown as Tx;
const afip = { fake: true } as unknown as Awaited<ReturnType<typeof reserveArcaNumber>>['afip'];

const INVOICE = {
  id: 'inv-1',
  companyId: 'company-1',
  pointOfSaleId: 'pos-1',
  pointOfSaleNumber: 2,
  voucherType: 'FACTURA_A' as const,
};

// Factura A de 1 línea al 21%, emitida hoy, a un cliente con CUIT
const storedInvoice = (overrides: Record<string, unknown> = {}) => ({
  id: 'inv-1',
  companyId: 'company-1',
  voucherType: 'FACTURA_A',
  fullNumber: '0002-00000008',
  issueDate: new Date(),
  dueDate: null,
  netTaxed: 100,
  netNonTaxed: 0,
  netExempt: 0,
  vatAmount: 21,
  total: 121,
  pointOfSale: { number: 2 },
  customer: { taxId: '30-71234567-8', taxCondition: 'RESPONSABLE_INSCRIPTO' },
  lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, product: { type: 'PRODUCT' } }],
  perceptions: [],
  originalInvoice: null,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  tx.$executeRaw.mockImplementation(async () => {
    calls.push('lock');
    return 1;
  });
  arca.createArcaClient.mockResolvedValue(afip);
  arca.getLastAuthorized.mockImplementation(async () => {
    calls.push('getLastAuthorized');
    return 7;
  });
  tx.arcaRequest.findFirst.mockResolvedValue(null);
  tx.salesInvoice.findFirst.mockResolvedValue(null);
  tx.salesInvoice.update.mockResolvedValue({});
  tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(storedInvoice());
  tx.arcaCredential.findFirst.mockResolvedValue({ cuit: '20-12345678-6' });
});

describe('reserveArcaNumber', () => {
  it('reserva last+1 y guarda fullNumber', async () => {
    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(8);
    expect(reserved.recovered).toBeUndefined();
    expect(arca.getLastAuthorized).toHaveBeenCalledWith(afip, 2, 1);
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { fullNumber: '0002-00000008' },
    });
  });

  it('toma el advisory lock antes de consultar a ARCA', async () => {
    await reserveArcaNumber(fakeTx, INVOICE);

    expect(calls).toEqual(['lock', 'getLastAuthorized']);
    const [sql, ...params] = tx.$executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(sql.join('?')).toContain('pg_advisory_xact_lock(hashtext(');
    expect(params).toEqual(['company-1:pos-1:FACTURA_A']);
  });

  it('número ya usado localmente → error claro', async () => {
    tx.salesInvoice.findFirst.mockResolvedValue({ id: 'otra' });

    await expect(reserveArcaNumber(fakeTx, INVOICE)).rejects.toThrow(
      'ARCA asigna el número 8, que ya existe en este punto de venta. Usá un punto de venta dado de alta solo para factura electrónica.',
    );
    expect(tx.salesInvoice.findFirst).toHaveBeenCalledWith({
      where: { pointOfSaleId: 'pos-1', voucherType: 'FACTURA_A', number: 8, id: { not: 'inv-1' } },
      select: { id: true },
    });
    expect(tx.salesInvoice.update).not.toHaveBeenCalled();
  });

  it('recupera un CAE aprobado sin pedir otro', async () => {
    const caeExpiry = new Date('2027-01-01T00:00:00.000Z');
    tx.arcaRequest.findFirst.mockResolvedValue({ cae: '75123456789012' });
    arca.getVoucherInfo.mockResolvedValue({ cae: '75123456789012', caeExpiry, impTotal: 121, docNro: 30712345678 });

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(7);
    expect(reserved.recovered).toEqual({ cae: '75123456789012', caeExpiry });
    expect(arca.getVoucherInfo).toHaveBeenCalledWith(afip, 7, 2, 1);
    expect(tx.arcaRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { invoiceId: 'inv-1', result: 'A', cae: { not: null } } }),
    );

    const result = await authorizeReservedInvoice(fakeTx, 'inv-1', reserved);

    expect(result).toEqual({ cae: '75123456789012', caeExpiry });
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();
    expect(tx.salesInvoice.update).toHaveBeenLastCalledWith({
      where: { id: 'inv-1' },
      data: { number: 7, cae: '75123456789012', caeExpiryDate: caeExpiry },
    });
  });

  it('el CAE aprobado no coincide con el último de ARCA → reserva uno nuevo', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue({ cae: '75123456789012' });
    arca.getVoucherInfo.mockResolvedValue({ cae: '99999999999999', caeExpiry: new Date(), impTotal: 1, docNro: 1 });

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(8);
    expect(reserved.recovered).toBeUndefined();
  });

  it('un error de ARCA al consultar el comprobante corta la reserva', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue({ cae: '75123456789012' });
    arca.getVoucherInfo.mockRejectedValue(new Error('ARCA devolvió un error en FECompConsultar: [600] No autorizado'));

    await expect(reserveArcaNumber(fakeTx, INVOICE)).rejects.toThrow('ARCA devolvió un error en FECompConsultar');
    expect(tx.salesInvoice.update).not.toHaveBeenCalled();
  });
});

describe('authorizeReservedInvoice', () => {
  const reserved = () => ({ afip, number: 8 });

  it('rechazo → ArcaRejectedError con observaciones y log en arca_requests', async () => {
    arca.authorizeVoucher.mockResolvedValue({
      approved: false,
      observations: ['[10016] El campo CbteFch es inválido'],
      errors: ['[10000] Error general'],
    });

    const error = await authorizeReservedInvoice(fakeTx, 'inv-1', reserved()).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ArcaRejectedError);
    expect((error as InstanceType<typeof ArcaRejectedError>).observations).toEqual(['[10016] El campo CbteFch es inválido']);
    expect((error as InstanceType<typeof ArcaRejectedError>).errors).toEqual(['[10000] Error general']);
    expect(arca.logArcaRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'company-1',
        invoiceId: 'inv-1',
        method: 'FECAESolicitar',
        result: 'R',
        observations: expect.stringContaining('CbteFch'),
      }),
    );
    expect(tx.salesInvoice.update).not.toHaveBeenCalled();
    expect(arcaFailure(error)).toEqual({
      error: (error as Error).message,
      arca: { observations: ['[10016] El campo CbteFch es inválido'], errors: ['[10000] Error general'] },
    });
  });

  it('aprobado → guarda cae y caeExpiryDate', async () => {
    const caeExpiry = new Date('2027-01-01T03:00:00.000Z');
    arca.authorizeVoucher.mockResolvedValue({
      approved: true,
      cae: '75123456789012',
      caeExpiry,
      observations: [],
      errors: [],
    });

    const result = await authorizeReservedInvoice(fakeTx, 'inv-1', reserved());

    expect(result).toEqual({ cae: '75123456789012', caeExpiry });
    const [, request] = arca.authorizeVoucher.mock.calls[0];
    expect(request).toMatchObject({ PtoVta: 2, CbteTipo: 1, CbteDesde: 8, CbteHasta: 8, ImpNeto: 100, ImpIVA: 21, ImpTotal: 121, DocNro: 30712345678 });
    expect(arca.logArcaRequest).toHaveBeenCalledWith(
      expect.objectContaining({ invoiceId: 'inv-1', result: 'A', cae: '75123456789012' }),
    );
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { number: 8, cae: '75123456789012', caeExpiryDate: caeExpiry },
    });
  });

  it('el log se registra antes de guardar el número (la fila no queda bloqueada para arca_requests)', async () => {
    arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });
    arca.logArcaRequest.mockImplementation(async () => {
      expect(tx.salesInvoice.update).not.toHaveBeenCalled();
    });

    await authorizeReservedInvoice(fakeTx, 'inv-1', reserved());
    expect(arca.logArcaRequest).toHaveBeenCalledTimes(1);
  });

  it('sin vincular el log a la factura (comprobante creado en la misma transacción)', async () => {
    arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });

    await authorizeReservedInvoice(fakeTx, 'inv-1', reserved(), { linkLogToInvoice: false });

    expect(arca.logArcaRequest.mock.calls[0][0].invoiceId).toBeUndefined();
  });

  it('nota de crédito: informa la factura original como comprobante asociado', async () => {
    tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(
      storedInvoice({
        voucherType: 'NOTA_CREDITO_A',
        originalInvoice: {
          voucherType: 'FACTURA_A',
          number: 5,
          fullNumber: '0002-00000005',
          issueDate: new Date(),
          cae: '70000000000001',
          pointOfSale: { number: 2, afipEnabled: true },
        },
      }),
    );
    arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });

    await authorizeReservedInvoice(fakeTx, 'inv-1', reserved());

    const [, request] = arca.authorizeVoucher.mock.calls[0];
    expect(request.CbtesAsoc).toEqual([
      expect.objectContaining({ Tipo: 1, PtoVta: 2, Nro: 5, Cuit: '20123456786' }),
    ]);
  });

  it('nota de una factura original todavía en borrador → error claro sin llamar a ARCA', async () => {
    tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(
      storedInvoice({
        voucherType: 'NOTA_CREDITO_A',
        originalInvoice: {
          voucherType: 'FACTURA_A',
          number: null,
          fullNumber: '0002-BORRADOR',
          issueDate: new Date(),
          cae: null,
          pointOfSale: { number: 2, afipEnabled: true },
        },
      }),
    );

    const error = await authorizeReservedInvoice(fakeTx, 'inv-1', reserved()).catch((e: unknown) => e);

    expect((error as Error).message).toBe(
      'La factura original 0002-BORRADOR todavía es un borrador sin número: confirmala antes de autorizar la nota',
    );
    expect(arcaFailure(error)).toEqual({ error: (error as Error).message });
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();
  });

  it('error de comunicación con ARCA: se registra y se informa en castellano', async () => {
    arca.authorizeVoucher.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const error = await authorizeReservedInvoice(fakeTx, 'inv-1', reserved()).catch((e: unknown) => e);

    expect((error as Error).message).toBe('Error de comunicación con ARCA: connect ECONNREFUSED');
    expect(arca.logArcaRequest).toHaveBeenCalledWith(expect.objectContaining({ result: 'R' }));
    expect(arcaFailure(error)).toEqual({ error: 'Error de comunicación con ARCA: connect ECONNREFUSED' });
  });
});

describe('arcaFailure', () => {
  it('un error inesperado (base de datos, bug) no es una falla de ARCA', () => {
    expect(arcaFailure(new Error('deadlock detected'))).toBeNull();
  });
});
