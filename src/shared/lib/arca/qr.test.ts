import moment from 'moment';
import { describe, expect, it } from 'vitest';

import { buildArcaQrUrl } from './qr';

describe('buildArcaQrUrl', () => {
  const input = {
    issueDate: moment('2026-12-22', 'YYYY-MM-DD').toDate(),
    cuit: '30500123457',
    pointOfSale: 2,
    cbteTipo: 1,
    number: 8,
    total: 1210,
    docTipo: 80,
    docNro: 20111111112,
    cae: '74123456789012',
  };

  it('arma la URL de ARCA con el JSON en base64 (RG 4892)', () => {
    const url = buildArcaQrUrl(input);
    expect(url.startsWith('https://www.afip.gob.ar/fe/qr/?p=')).toBe(true);
    const p = decodeURIComponent(url.split('?p=')[1]);
    expect(Buffer.from(p, 'base64').toString('utf8')).toBe(
      '{"ver":1,"fecha":"2026-12-22","cuit":30500123457,"ptoVta":2,"tipoCmp":1,"nroCmp":8,"importe":1210,"moneda":"PES","ctz":1,"tipoDocRec":80,"nroDocRec":20111111112,"tipoCodAut":"E","codAut":74123456789012}',
    );
  });

  it('normaliza el CUIT con guiones', () => {
    const url = buildArcaQrUrl({ ...input, cuit: '30-50012345-7' });
    const p = decodeURIComponent(url.split('?p=')[1]);
    expect(JSON.parse(Buffer.from(p, 'base64').toString('utf8')).cuit).toBe(30500123457);
  });
});
