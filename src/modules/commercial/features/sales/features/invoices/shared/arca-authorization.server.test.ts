import moment from 'moment';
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
  approvedAttemptIssueDate,
  hasRecoverableArcaAttempt,
  reserveArcaNumber,
  validateArcaInvoice,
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
  tx.arcaCredential.findFirst.mockResolvedValue({ cuit: '20-12345678-6', environment: 'HOMOLOGACION' });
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

  // Último FECAESolicitar de esta factura, como lo deja logArcaRequest
  const TODAY = moment().format('YYYYMMDD');
  const sentRequest = { CbteTipo: 1, PtoVta: 2, CbteDesde: 5, CbteHasta: 5, DocTipo: 80, DocNro: 30712345678, ImpTotal: 121, CbteFch: TODAY };
  const approvedLog = { result: 'A', cae: '75123456789012', request: sentRequest, response: { approved: true } };
  const noResponseLog = { result: 'R', cae: null, request: sentRequest, response: { error: 'Error de comunicación con ARCA: socket hang up', noResponse: true } };
  const rejectedLog = { result: 'R', cae: null, request: sentRequest, response: { approved: false, errors: ['[10016] Fecha'], observations: [] } };
  const arcaVoucher = (overrides: Record<string, unknown> = {}) => ({
    cae: '75123456789012', caeExpiry: new Date('2027-01-01T00:00:00.000Z'), impTotal: 121, docNro: 30712345678,
    docTipo: 80, cbteTipo: 1, cbteFch: TODAY, ...overrides,
  });

  it('recupera un CAE aprobado sin pedir otro', async () => {
    const caeExpiry = new Date('2027-01-01T00:00:00.000Z');
    arca.getLastAuthorized.mockResolvedValue(5);
    tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
    arca.getVoucherInfo.mockResolvedValue(arcaVoucher({ caeExpiry }));

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(5);
    expect(reserved.recovered).toEqual({ cae: '75123456789012', caeExpiry });
    expect(arca.getVoucherInfo).toHaveBeenCalledWith(afip, 5, 2, 1);
    expect(tx.arcaRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { invoiceId: 'inv-1', method: 'FECAESolicitar' } }),
    );

    const result = await authorizeReservedInvoice(fakeTx, 'inv-1', reserved);

    expect(result).toEqual({ cae: '75123456789012', caeExpiry });
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();
    expect(tx.salesInvoice.update).toHaveBeenLastCalledWith({
      where: { id: 'inv-1' },
      data: { number: 5, cae: '75123456789012', caeExpiryDate: caeExpiry, arcaEnvironment: 'HOMOLOGACION' },
    });
  });

  it('recupera por el número enviado aunque last haya avanzado', async () => {
    arca.getLastAuthorized.mockResolvedValue(9); // otra factura se autorizó después
    tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
    arca.getVoucherInfo.mockResolvedValue(arcaVoucher());

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(arca.getVoucherInfo).toHaveBeenCalledWith(afip, 5, 2, 1);
    expect(reserved.number).toBe(5);
    expect(reserved.recovered?.cae).toBe('75123456789012');
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({ where: { id: 'inv-1' }, data: { fullNumber: '0002-00000005' } });
  });

  it('respuesta perdida: recupera si ARCA tiene N con los mismos datos', async () => {
    arca.getLastAuthorized.mockResolvedValue(6);
    tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
    arca.getVoucherInfo.mockResolvedValue(arcaVoucher({ cae: '75999999999999' }));

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(arca.getVoucherInfo).toHaveBeenCalledWith(afip, 5, 2, 1);
    expect(reserved.number).toBe(5);
    expect(reserved.recovered?.cae).toBe('75999999999999');
  });

  it('respuesta perdida: datos distintos en N → pide last+1', async () => {
    arca.getLastAuthorized.mockResolvedValue(6);
    tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
    arca.getVoucherInfo.mockResolvedValue(arcaVoucher({ impTotal: 500 }));

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(arca.getVoucherInfo).toHaveBeenCalledWith(afip, 5, 2, 1);
    expect(reserved.number).toBe(7);
    expect(reserved.recovered).toBeUndefined();
  });

  it('respuesta perdida: ARCA no tiene N (602) → pide last+1', async () => {
    arca.getLastAuthorized.mockResolvedValue(4);
    tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
    arca.getVoucherInfo.mockResolvedValue(null);

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(5);
    expect(reserved.recovered).toBeUndefined();
  });

  it('rechazo de ARCA previo no recupera', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue(rejectedLog);

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    // Mira el último intento de esta factura, cualquiera sea su resultado
    expect(tx.arcaRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { invoiceId: 'inv-1', method: 'FECAESolicitar' } }),
    );
    expect(arca.getVoucherInfo).not.toHaveBeenCalled();
    expect(reserved.number).toBe(8);
    expect(reserved.recovered).toBeUndefined();
  });

  it('N ya lo tiene otra factura local → no recupera, pide last+1', async () => {
    arca.getLastAuthorized.mockResolvedValue(6);
    tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
    arca.getVoucherInfo.mockResolvedValue(arcaVoucher());
    tx.salesInvoice.findFirst.mockImplementation(async ({ where }: { where: { number: number } }) =>
      where.number === 5 ? { id: 'otra' } : null,
    );

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(7);
    expect(reserved.recovered).toBeUndefined();
  });

  it('el CAE aprobado no coincide con el de ARCA en N → reserva uno nuevo', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
    arca.getVoucherInfo.mockResolvedValue(arcaVoucher({ cae: '99999999999999' }));

    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.number).toBe(8);
    expect(reserved.recovered).toBeUndefined();
  });

  it('devuelve el ambiente y el CUIT de la credencial con la que se autoriza', async () => {
    const reserved = await reserveArcaNumber(fakeTx, INVOICE);

    expect(reserved.issuer).toEqual({ cuit: '20-12345678-6', environment: 'HOMOLOGACION' });
  });

  describe('recuperación de un comprobante que cambió desde el intento', () => {
    it('aprobado, pero el total actual difiere del enviado → error explícito, sin pedir otro número', async () => {
      tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
      arca.getVoucherInfo.mockResolvedValue(arcaVoucher());
      tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(
        storedInvoice({ netTaxed: 200, vatAmount: 42, total: 242, lines: [{ vatRate: 21, subtotal: 200, vatAmount: 42, product: { type: 'PRODUCT' } }] }),
      );

      await expect(reserveArcaNumber(fakeTx, INVOICE)).rejects.toThrow(
        'El comprobante cambió después de enviarlo a ARCA (total) y ARCA ya autorizó el número 5 con los datos anteriores',
      );
      expect(tx.salesInvoice.update).not.toHaveBeenCalled();
    });

    it('sin respuesta, ARCA tiene N, pero cambió el cliente (documento) → error explícito', async () => {
      tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
      arca.getVoucherInfo.mockResolvedValue(arcaVoucher({ cae: '75999999999999' }));
      tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(
        storedInvoice({ customer: { taxId: '20-11111111-2', taxCondition: 'RESPONSABLE_INSCRIPTO' } }),
      );

      const error = await reserveArcaNumber(fakeTx, INVOICE).catch((e: unknown) => e);

      expect((error as Error).message).toContain('(documento del cliente)');
      expect(arcaFailure(error)).toEqual({ error: (error as Error).message });
      expect(tx.salesInvoice.update).not.toHaveBeenCalled();
    });

    it('cambió la fecha de emisión → error que la nombra (la ventana de fechas no aplica a la comparación)', async () => {
      tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
      arca.getVoucherInfo.mockResolvedValue(arcaVoucher());
      tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(storedInvoice({ issueDate: new Date(2020, 0, 1, 12) }));

      await expect(reserveArcaNumber(fakeTx, INVOICE)).rejects.toThrow('(fecha de emisión)');
    });

    it('sin cambios → recupera (la comparación usa el pedido que se armaría hoy)', async () => {
      tx.arcaRequest.findFirst.mockResolvedValue(approvedLog);
      arca.getVoucherInfo.mockResolvedValue(arcaVoucher());

      const reserved = await reserveArcaNumber(fakeTx, INVOICE);

      expect(reserved.recovered?.cae).toBe('75123456789012');
    });
  });

  describe('ND/NC por diferencia de cambio (clave estable del recibo)', () => {
    const context = { receiptId: 'rec-1', originalInvoiceId: 'inv-orig', voucherType: 'NOTA_DEBITO_A' as const };

    it('busca el último intento por recibo + factura original + tipo, no por id de la nota', async () => {
      await reserveArcaNumber(fakeTx, INVOICE, { attemptContext: context });

      expect(tx.arcaRequest.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: 'company-1',
            method: 'FECAESolicitar',
            AND: [
              { request: { path: ['_context', 'receiptId'], equals: 'rec-1' } },
              { request: { path: ['_context', 'originalInvoiceId'], equals: 'inv-orig' } },
              { request: { path: ['_context', 'voucherType'], equals: 'NOTA_DEBITO_A' } },
            ],
          },
        }),
      );
    });

    it('el log del intento lleva la clave en el request, pero a ARCA no se le envía', async () => {
      arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });

      await authorizeReservedInvoice(fakeTx, 'inv-1', { afip, number: 8, issuer: null }, { linkLogToInvoice: false, attemptContext: context });

      const [, sent] = arca.authorizeVoucher.mock.calls[0];
      expect(sent).not.toHaveProperty('_context');
      expect(arca.logArcaRequest.mock.calls[0][0].request).toMatchObject({ CbteDesde: 8, _context: context });
    });
  });

  it('un error de ARCA al consultar el comprobante corta la reserva', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue({ result: 'A', cae: '75123456789012', request: { CbteDesde: 5 }, response: {} });
    arca.getVoucherInfo.mockRejectedValue(new Error('ARCA devolvió un error en FECompConsultar: [600] No autorizado'));

    await expect(reserveArcaNumber(fakeTx, INVOICE)).rejects.toThrow('ARCA devolvió un error en FECompConsultar');
    expect(tx.salesInvoice.update).not.toHaveBeenCalled();
  });
});

describe('authorizeReservedInvoice', () => {
  const reserved = () => ({ afip, number: 8, issuer: { cuit: '20-12345678-6', environment: 'HOMOLOGACION' } });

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
    // CUIT emisor y ambiente quedan en el log (fuente del QR si la credencial cambia)
    expect(arca.logArcaRequest.mock.calls[0][0].request._emisor).toEqual({ cuit: '20-12345678-6', environment: 'HOMOLOGACION' });
    expect(tx.salesInvoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { number: 8, cae: '75123456789012', caeExpiryDate: caeExpiry, arcaEnvironment: 'HOMOLOGACION' },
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
    expect(arca.logArcaRequest).toHaveBeenCalledWith(
      expect.objectContaining({ result: 'R', response: expect.objectContaining({ noResponse: true }) }),
    );
    expect(arcaFailure(error)).toEqual({ error: 'Error de comunicación con ARCA: connect ECONNREFUSED' });
  });
});

describe('timeout de la transacción durante la llamada a ARCA', () => {
  it('"Transaction already closed" → error en castellano que pide reintentar', async () => {
    arca.authorizeVoucher.mockResolvedValue({ approved: true, cae: '75123456789012', caeExpiry: new Date(), observations: [], errors: [] });
    tx.salesInvoice.update.mockRejectedValue(
      Object.assign(new Error('Transaction API error: Transaction already closed: A query cannot be executed on an expired transaction.'), { code: 'P2028' }),
    );

    const error = await authorizeReservedInvoice(fakeTx, 'inv-1', { afip, number: 8, issuer: null }).catch((e: unknown) => e);

    expect((error as Error).message).toBe(
      'La confirmación tardó demasiado esperando a ARCA y se canceló. Volvé a confirmar sin modificar los datos: si ARCA llegó a autorizar el comprobante, se recupera su CAE en lugar de pedir otro.',
    );
    expect(arcaFailure(error)).toEqual({ error: (error as Error).message });
  });
});

describe('validateArcaInvoice', () => {
  it('valida sin llamar a ARCA (cliente sin CUIT → ArcaValidationError)', async () => {
    tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(
      storedInvoice({ customer: { taxId: null, taxCondition: 'RESPONSABLE_INSCRIPTO' } }),
    );

    const error = await validateArcaInvoice(fakeTx, 'inv-1').catch((e: unknown) => e);

    expect(arcaFailure(error)).toEqual({ error: 'El cliente requiere CUIT o documento para emitir este comprobante' });
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();
    expect(arca.createArcaClient).not.toHaveBeenCalled();
  });

  it('comprobante válido → no tira', async () => {
    await expect(validateArcaInvoice(fakeTx, 'inv-1')).resolves.toBeUndefined();
  });
});

describe('intento sin respuesta que ARCA no autorizó', () => {
  const OLD = moment().subtract(20, 'days');
  const sentRequest = { CbteTipo: 1, PtoVta: 2, CbteDesde: 5, CbteHasta: 5, DocTipo: 80, DocNro: 30712345678, ImpTotal: 121, CbteFch: OLD.format('YYYYMMDD') };
  const noResponseLog = { result: 'R', cae: null, request: sentRequest, response: { error: 'Error de comunicación con ARCA: socket hang up', noResponse: true } };

  it('ARCA no tiene N → registra la resolución "no autorizado" para ese comprobante', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
    arca.getVoucherInfo.mockResolvedValue(null);

    await reserveArcaNumber(fakeTx, INVOICE);

    expect(arca.logArcaRequest).toHaveBeenCalledTimes(1);
    const entry = arca.logArcaRequest.mock.calls[0][0];
    expect(entry).toMatchObject({ companyId: 'company-1', invoiceId: 'inv-1', method: 'FECAESolicitar', result: 'R' });
    expect(entry.response).toEqual({ resolved: 'not-authorized', number: 5 });
    expect(entry.request).toMatchObject({ CbteDesde: 5 });
  });

  it('ARCA tiene N con otros datos → también se resuelve como no autorizado', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
    arca.getVoucherInfo.mockResolvedValue({ cae: '75999999999999', caeExpiry: new Date(), impTotal: 999, docNro: 1, docTipo: 80, cbteTipo: 1, cbteFch: sentRequest.CbteFch });

    await reserveArcaNumber(fakeTx, INVOICE);

    expect(arca.logArcaRequest.mock.calls[0][0].response).toEqual({ resolved: 'not-authorized', number: 5 });
  });

  it('un intento aprobado que no coincide no se marca como resuelto', async () => {
    tx.arcaRequest.findFirst.mockResolvedValue({ result: 'A', cae: '75123456789012', request: sentRequest, response: { approved: true } });
    arca.getVoucherInfo.mockResolvedValue(null);

    await reserveArcaNumber(fakeTx, INVOICE);

    expect(arca.logArcaRequest).not.toHaveBeenCalled();
  });

  it('nota por diferencia de cambio: la resolución lleva la clave del recibo y no se vincula a la nota', async () => {
    const context = { receiptId: 'rec-1', originalInvoiceId: 'inv-orig', voucherType: 'NOTA_DEBITO_A' as const };
    tx.arcaRequest.findFirst.mockResolvedValue(noResponseLog);
    arca.getVoucherInfo.mockResolvedValue(null);

    await reserveArcaNumber(fakeTx, INVOICE, { attemptContext: context });

    const entry = arca.logArcaRequest.mock.calls[0][0];
    expect(entry.invoiceId).toBeUndefined();
    expect(entry.request).toMatchObject({ CbteDesde: 5, _context: context });
  });

  it('fecha fuera de la ventana: confirmar falla por la fecha y después el borrador ya no queda bloqueado', async () => {
    // arca_requests en memoria (logArcaRequest usa el prisma global: sobrevive al rollback)
    const logs: Array<{ invoiceId?: string; method: string; result: string; cae?: string | null; request: unknown; response: unknown }> = [
      { invoiceId: 'inv-1', method: 'FECAESolicitar', ...noResponseLog },
    ];
    const findLast = async ({ where }: { where: { invoiceId?: string; method: string } }) => {
      const last = logs.filter((l) => l.invoiceId === where.invoiceId && l.method === where.method).at(-1);
      return last ? { result: last.result, cae: last.cae ?? null, request: last.request, response: last.response } : null;
    };
    tx.arcaRequest.findFirst.mockImplementation(findLast as never);
    arca.logArcaRequest.mockImplementation(async (entry: (typeof logs)[number]) => {
      logs.push(entry);
    });
    arca.getLastAuthorized.mockResolvedValue(4);
    arca.getVoucherInfo.mockResolvedValue(null); // ARCA nunca lo autorizó
    tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(storedInvoice({ issueDate: OLD.toDate() }));
    const client = { arcaRequest: { findFirst: vi.fn(findLast) } };
    expect(await hasRecoverableArcaAttempt(client as never, 'inv-1')).toBe(true);

    // Lo que hace confirmInvoice dentro de la transacción
    const confirm = async () => authorizeReservedInvoice(fakeTx, 'inv-1', await reserveArcaNumber(fakeTx, INVOICE));
    await expect(confirm()).rejects.toThrow('La fecha de emisión debe estar a no más de 5 días de hoy');
    expect(arca.authorizeVoucher).not.toHaveBeenCalled();

    // La transacción se revirtió, pero la resolución quedó: ya se puede editar o anular el borrador
    expect(await hasRecoverableArcaAttempt(client as never, 'inv-1')).toBe(false);
  });
});

describe('nota por diferencia de cambio reintentada otro día', () => {
  const context = { receiptId: 'rec-1', originalInvoiceId: 'inv-orig', voucherType: 'NOTA_DEBITO_A' as const };
  const key = { companyId: 'company-1', context };

  it('approvedAttemptIssueDate: intento aprobado → mediodía argentino del CbteFch enviado', async () => {
    const client = { arcaRequest: { findFirst: vi.fn() } };
    client.arcaRequest.findFirst.mockResolvedValueOnce({ result: 'A', cae: '75123456789012', request: { CbteFch: '20261221' }, response: {} });
    expect((await approvedAttemptIssueDate(client, key))?.toISOString()).toBe('2026-12-21T15:00:00.000Z');
    expect(client.arcaRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: 'company-1', method: 'FECAESolicitar' }) }),
    );

    // Sin respuesta, rechazado o sin intentos: la nota usa la fecha de hoy
    client.arcaRequest.findFirst.mockResolvedValueOnce({ result: 'R', cae: null, request: { CbteFch: '20261221' }, response: { noResponse: true } });
    expect(await approvedAttemptIssueDate(client, key)).toBeNull();
    client.arcaRequest.findFirst.mockResolvedValueOnce(null);
    expect(await approvedAttemptIssueDate(client, key)).toBeNull();
  });

  it('validateArcaInvoice no aplica la ventana de fechas si la nota tiene un intento recuperable', async () => {
    tx.salesInvoice.findUniqueOrThrow.mockResolvedValue(storedInvoice({ issueDate: moment().subtract(20, 'days').toDate() }));

    tx.arcaRequest.findFirst.mockResolvedValueOnce(null);
    await expect(validateArcaInvoice(fakeTx, 'inv-1', { attemptKey: key })).rejects.toThrow('La fecha de emisión debe estar');

    tx.arcaRequest.findFirst.mockResolvedValueOnce({ result: 'A', cae: '75123456789012', request: {}, response: {} });
    await expect(validateArcaInvoice(fakeTx, 'inv-1', { attemptKey: key })).resolves.toBeUndefined();

    // Sin clave (factura común): la ventana se valida siempre (confirmInvoice decide antes)
    await expect(validateArcaInvoice(fakeTx, 'inv-1')).rejects.toThrow('La fecha de emisión debe estar');
  });
});

describe('hasRecoverableArcaAttempt', () => {
  it('aprobado con CAE o sin respuesta → true; rechazo de ARCA o sin intentos → false', async () => {
    const client = { arcaRequest: { findFirst: vi.fn() } };
    client.arcaRequest.findFirst.mockResolvedValueOnce({ result: 'A', cae: '75123456789012', response: {} });
    expect(await hasRecoverableArcaAttempt(client, 'inv-1')).toBe(true);
    client.arcaRequest.findFirst.mockResolvedValueOnce({ result: 'R', cae: null, response: { noResponse: true, error: 'x' } });
    expect(await hasRecoverableArcaAttempt(client, 'inv-1')).toBe(true);
    client.arcaRequest.findFirst.mockResolvedValueOnce({ result: 'R', cae: null, response: { approved: false } });
    expect(await hasRecoverableArcaAttempt(client, 'inv-1')).toBe(false);
    client.arcaRequest.findFirst.mockResolvedValueOnce(null);
    expect(await hasRecoverableArcaAttempt(client, 'inv-1')).toBe(false);
  });
});

describe('arcaFailure', () => {
  it('un error inesperado (base de datos, bug) no es una falla de ARCA', () => {
    expect(arcaFailure(new Error('deadlock detected'))).toBeNull();
  });
});
