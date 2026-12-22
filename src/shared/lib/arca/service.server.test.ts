import type { Afip } from 'afip.ts';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));
vi.mock('./client.server', () => ({ createArcaClient: vi.fn() }));

import { createArcaClient } from './client.server';
import { authorizeVoucher, getArcaSalesPoints, getVoucherInfo } from './service.server';
import type { WsfeVoucherRequest } from './voucher-mapping';

/** Afip falso (sin red) con solo los métodos de electronicBillingService que se usan. */
const fakeAfip = (service: object) => ({ electronicBillingService: service }) as unknown as Afip;

const req = { CbteDesde: 5, CbteHasta: 5 } as WsfeVoucherRequest;

describe('authorizeVoucher', () => {
  it('aprobado con observaciones', async () => {
    const afip = fakeAfip({
      createVoucher: async () => ({
        cae: '75123456789012',
        caeFchVto: '20270101',
        response: {
          FeCabResp: { Resultado: 'A' },
          FeDetResp: {
            FECAEDetResponse: [{ Observaciones: { Obs: [{ Code: 10063, Msg: 'Observación X' }] } }],
          },
          Errors: undefined,
        },
      }),
    });
    const r = await authorizeVoucher(afip, req);
    expect(r.approved).toBe(true);
    expect(r.cae).toBe('75123456789012');
    expect(r.caeExpiry?.getFullYear()).toBe(2027);
    expect(r.observations).toEqual(['[10063] Observación X']);
    expect(r.errors).toEqual([]);
  });

  it('rechazado con errores: sin CAE', async () => {
    const afip = fakeAfip({
      createVoucher: async () => ({
        cae: undefined,
        caeFchVto: undefined,
        response: {
          FeCabResp: { Resultado: 'R' },
          FeDetResp: { FECAEDetResponse: [{}] },
          Errors: { Err: [{ Code: 10016, Msg: 'Número no correlativo' }] },
        },
      }),
    });
    const r = await authorizeVoucher(afip, req);
    expect(r.approved).toBe(false);
    expect(r.cae).toBeUndefined();
    expect(r.errors).toEqual(['[10016] Número no correlativo']);
  });
});

describe('getVoucherInfo', () => {
  it('comprobante encontrado', async () => {
    const afip = fakeAfip({
      getVoucherInfo: async () => ({
        ResultGet: {
          CodAutorizacion: '75123456789012',
          FchVto: '20270101',
          ImpTotal: 121,
          DocNro: 30500123457,
          DocTipo: 80,
          CbteFch: '20261222',
          CbteTipo: 6,
        },
      }),
    });
    const r = await getVoucherInfo(afip, 5, 1, 1);
    expect(r).toMatchObject({
      cae: '75123456789012',
      impTotal: 121,
      docNro: 30500123457,
      docTipo: 80,
      cbteFch: '20261222',
      cbteTipo: 6,
    });
  });

  it('602 (sin resultados) → null', async () => {
    const afip = fakeAfip({
      getVoucherInfo: async () => ({ Errors: { Err: [{ Code: 602, Msg: 'Sin Resultados' }] } }),
    });
    expect(await getVoucherInfo(afip, 5, 1, 1)).toBeNull();
  });

  it('null de afip.ts (602 lanzado) → null', async () => {
    const afip = fakeAfip({ getVoucherInfo: async () => null });
    expect(await getVoucherInfo(afip, 5, 1, 1)).toBeNull();
  });

  it('otro error (600 token inválido) → tira, no null', async () => {
    const afip = fakeAfip({
      getVoucherInfo: async () => ({ Errors: { Err: [{ Code: 600, Msg: 'Token inválido' }] } }),
    });
    await expect(getVoucherInfo(afip, 5, 1, 1)).rejects.toThrow(/600/);
  });
});

describe('getArcaSalesPoints', () => {
  const withResult = (FEParamGetPtosVentaResult: object) =>
    vi.mocked(createArcaClient).mockResolvedValue(
      fakeAfip({ getSalesPoints: async () => ({ FEParamGetPtosVentaResult }) }),
    );

  it('lista los puntos de venta y marca bloqueados/dados de baja', async () => {
    withResult({
      ResultGet: {
        PtoVenta: [
          { Nro: 1, Bloqueado: 'N', FchBaja: 'NULL' },
          { Nro: 2, Bloqueado: 'S', FchBaja: 'NULL' },
        ],
      },
    });
    expect(await getArcaSalesPoints('c1')).toEqual([
      { number: 1, enabled: true },
      { number: 2, enabled: false },
    ]);
  });

  it('602 (sin resultados) → []', async () => {
    withResult({ Errors: { Err: [{ Code: 602, Msg: 'Sin Resultados' }] } });
    expect(await getArcaSalesPoints('c1')).toEqual([]);
  });

  it('otro error → tira', async () => {
    withResult({ Errors: { Err: [{ Code: 600, Msg: 'Token inválido' }] } });
    await expect(getArcaSalesPoints('c1')).rejects.toThrow(/600/);
  });
});

describe('fechas que devuelve ARCA', () => {
  it('el vencimiento del CAE es el mediodía argentino del día informado (igual en cualquier zona)', async () => {
    const approved = await authorizeVoucher(
      fakeAfip({
        createVoucher: async () => ({
          cae: '75123456789012',
          caeFchVto: '20270101',
          response: { FeCabResp: { Resultado: 'A' }, FeDetResp: { FECAEDetResponse: [{}] }, Errors: undefined },
        }),
      }),
      req,
    );
    expect(approved.caeExpiry?.toISOString()).toBe('2027-01-01T15:00:00.000Z');

    const info = await getVoucherInfo(
      fakeAfip({
        getVoucherInfo: async () => ({
          ResultGet: { CodAutorizacion: '75123456789012', FchVto: '20270101', ImpTotal: 121, DocNro: 1, DocTipo: 80, CbteFch: '20261222' },
        }),
      }),
      5,
      1,
      1,
    );
    expect(info?.caeExpiry.toISOString()).toBe('2027-01-01T15:00:00.000Z');
  });
});
