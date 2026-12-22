import { describe, expect, it } from 'vitest';

import { buildArcaQrUrl } from './qr';

describe('buildArcaQrUrl', () => {
  const input = {
    issueDate: new Date('2026-12-22T15:00:00.000Z'), // 22/12 al mediodía argentino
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

describe('fecha del QR', () => {
  it('usa el día argentino aunque en UTC ya sea el día siguiente', () => {
    const url = buildArcaQrUrl({
      issueDate: new Date('2026-12-23T02:30:00.000Z'), // 22/12 23:30 en Argentina
      cuit: '30500123457',
      pointOfSale: 2,
      cbteTipo: 1,
      number: 8,
      total: 1210,
      docTipo: 80,
      docNro: 20111111112,
      cae: '74123456789012',
    });
    const payload = JSON.parse(atob(decodeURIComponent(url.split('?p=')[1])));
    expect(payload.fecha).toBe('2026-12-22');
  });
});
