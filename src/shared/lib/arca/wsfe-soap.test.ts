import { Afip } from 'afip.ts';
import moment from 'moment';
import { describe, expect, it } from 'vitest';

import { buildWsfeVoucher, type ArcaVoucherInput } from './voucher-mapping';

/** Captura el XML SOAP que node-soap armaría, sin tocar la red: el httpClient es un stub. */
async function captureSoapBody(production: boolean): Promise<string> {
  let captured = '';
  const httpClient = {
    request: (
      _url: string,
      data: unknown,
      callback: (err: Error | null, res?: unknown, body?: unknown) => void,
    ) => {
      captured = String(data);
      callback(new Error('stub: sin red'));
    },
  };

  const exp = moment().add(12, 'hours');
  const afip = new Afip({
    cuit: 20111111112,
    cert: 'x',
    key: 'x',
    production,
    handleTicket: true,
    credentials: {
      header: [
        { version: '1.0' },
        {
          source: '',
          destination: '',
          uniqueid: '',
          generationtime: moment(exp).subtract(12, 'hours').toISOString(),
          expirationtime: exp.toISOString(),
        },
      ],
      credentials: { token: 't', sign: 's' },
    },
  });
  // Inyecta el httpClient en las opciones SOAP internas de afip.ts (no hay API pública para eso).
  const internals = afip.electronicBillingService as unknown as {
    _soapParams: { options?: { httpClient: typeof httpClient } };
  };
  internals._soapParams.options = { httpClient };

  const today = new Date(2026, 11, 22);
  const input: ArcaVoucherInput = {
    voucherType: 'NOTA_CREDITO_A',
    pointOfSale: 1,
    number: 3,
    issueDate: today,
    dueDate: null,
    customer: { taxId: '30-50012345-7', taxCondition: 'RESPONSABLE_INSCRIPTO' },
    lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, productType: 'PRODUCT' }],
    netTaxed: 100,
    netNonTaxed: 0,
    netExempt: 0,
    vatAmount: 21,
    total: 121,
    perceptions: [],
    associated: {
      voucherType: 'FACTURA_A',
      pointOfSale: 1,
      number: 7,
      issueDate: new Date(2026, 11, 1),
      cuit: '20-11111111-2',
    },
  };

  await afip.electronicBillingService.createVoucher(buildWsfeVoucher(input, today)).catch(() => undefined);
  return captured;
}

describe.each([
  ['homologación', false],
  ['producción', true],
])('XML SOAP de FECAESolicitar (%s)', (_name, production) => {
  it('emite CondicionIVAReceptorId después de MonCotiz y antes de CbtesAsoc e Iva', async () => {
    const xml = await captureSoapBody(production);
    const pos = (tag: string) => xml.indexOf(`<${tag}>`);

    expect(pos('CondicionIVAReceptorId')).toBeGreaterThan(-1);
    expect(pos('MonCotiz')).toBeGreaterThan(-1);
    expect(pos('CondicionIVAReceptorId')).toBeGreaterThan(pos('MonCotiz'));
    expect(pos('CbtesAsoc')).toBeGreaterThan(pos('CondicionIVAReceptorId'));
    expect(pos('Iva')).toBeGreaterThan(pos('CondicionIVAReceptorId'));
  });
});
