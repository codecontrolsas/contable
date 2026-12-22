import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { resolveArcaQrSource } = await import('./qr-source.server');

const client = {
  arcaRequest: { findFirst: vi.fn() },
  arcaCredential: { findUnique: vi.fn() },
};
type Client = Parameters<typeof resolveArcaQrSource>[0];
const fakeClient = client as unknown as Client;

const approvedLog = {
  request: { CbteDesde: 8, DocTipo: 80, DocNro: 30712345678, _emisor: { cuit: '20-11111111-2', environment: 'PRODUCCION' } },
};

beforeEach(() => {
  vi.clearAllMocks();
  client.arcaRequest.findFirst.mockResolvedValue(approvedLog);
  client.arcaCredential.findUnique.mockResolvedValue({ cuit: '20-12345678-6' });
});

describe('resolveArcaQrSource', () => {
  it('CUIT de la credencial del ambiente que autorizó y documento del pedido aprobado', async () => {
    const source = await resolveArcaQrSource(fakeClient, { companyId: 'c-1', cae: '75123456789012', arcaEnvironment: 'PRODUCCION' });

    expect(source).toEqual({ cuit: '20123456786', doc: { docTipo: 80, docNro: 30712345678 } });
    expect(client.arcaCredential.findUnique).toHaveBeenCalledWith({
      where: { companyId_environment: { companyId: 'c-1', environment: 'PRODUCCION' } },
      select: { cuit: true },
    });
    // El pedido se busca por CAE: también encuentra los de ND/NC por diferencia de cambio (log sin factura)
    expect(client.arcaRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'c-1', cae: '75123456789012', result: 'A', method: 'FECAESolicitar' } }),
    );
  });

  it('sin ambiente (o sin credencial): CUIT del pedido aprobado', async () => {
    client.arcaCredential.findUnique.mockResolvedValue(null);

    expect(await resolveArcaQrSource(fakeClient, { companyId: 'c-1', cae: '75123456789012', arcaEnvironment: 'PRODUCCION' })).toEqual({
      cuit: '20111111112',
      doc: { docTipo: 80, docNro: 30712345678 },
    });
    expect(await resolveArcaQrSource(fakeClient, { companyId: 'c-1', cae: '75123456789012', arcaEnvironment: null })).toMatchObject({
      cuit: '20111111112',
    });
  });

  it('CAE cargado a mano (sin pedido ni ambiente) → sin datos: el PDF usa los de la empresa y el cliente', async () => {
    client.arcaRequest.findFirst.mockResolvedValue(null);

    expect(await resolveArcaQrSource(fakeClient, { companyId: 'c-1', cae: '75123456789012', arcaEnvironment: null })).toEqual({
      cuit: null,
      doc: null,
    });
  });

  it('sin CAE no consulta nada', async () => {
    expect(await resolveArcaQrSource(fakeClient, { companyId: 'c-1', cae: null, arcaEnvironment: null })).toEqual({ cuit: null, doc: null });
    expect(client.arcaRequest.findFirst).not.toHaveBeenCalled();
  });
});
