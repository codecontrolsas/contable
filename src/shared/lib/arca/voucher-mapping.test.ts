import { describe, expect, it } from 'vitest';

import {
  ArcaValidationError,
  assertIssueDateInWindow,
  buildWsfeVoucher,
  resolveConcept,
  resolveReceptorDoc,
  type ArcaVoucherInput,
} from './voucher-mapping';
import { ARCA_CF_IDENTIFICATION_THRESHOLD } from './constants';

// Fechas fiscales: mediodía argentino (15:00 UTC), independiente de la zona del proceso
const arDay = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 15));
const today = arDay(2026, 11, 22);

const base = (over: Partial<ArcaVoucherInput> = {}): ArcaVoucherInput => ({
  voucherType: 'FACTURA_A',
  pointOfSale: 1,
  number: 15,
  issueDate: today,
  dueDate: null,
  customer: { taxId: '30-50012345-7', taxCondition: 'RESPONSABLE_INSCRIPTO' },
  lines: [
    { vatRate: 21, subtotal: 100, vatAmount: 21, productType: 'PRODUCT' },
    { vatRate: 10.5, subtotal: 200, vatAmount: 21, productType: 'PRODUCT' },
  ],
  netTaxed: 300,
  netNonTaxed: 0,
  netExempt: 0,
  vatAmount: 42,
  total: 342,
  perceptions: [],
  associated: null,
  ...over,
});

describe('resolveReceptorDoc', () => {
  it('CUIT', () => {
    expect(resolveReceptorDoc('RESPONSABLE_INSCRIPTO', '30-50012345-7')).toEqual({ docTipo: 80, docNro: 30500123457 });
  });
  it('DNI', () => {
    expect(resolveReceptorDoc('CONSUMIDOR_FINAL', '12.345.678')).toEqual({ docTipo: 96, docNro: 12345678 });
  });
  it('consumidor final sin documento', () => {
    expect(resolveReceptorDoc('CONSUMIDOR_FINAL', null)).toEqual({ docTipo: 99, docNro: 0 });
  });
  it('RI sin documento falla', () => {
    expect(() => resolveReceptorDoc('RESPONSABLE_INSCRIPTO', null)).toThrow(ArcaValidationError);
  });
});

describe('resolveConcept', () => {
  it('productos, servicios y mezcla', () => {
    expect(resolveConcept([{ productType: 'PRODUCT' }])).toBe(1);
    expect(resolveConcept([{ productType: 'SERVICE' }])).toBe(2);
    expect(resolveConcept([{ productType: 'SERVICE' }, { productType: 'PRODUCT' }])).toBe(3);
  });
});

describe('assertIssueDateInWindow', () => {
  const daysAgo = (n: number) => arDay(2026, 11, 22 - n);
  it('concepto 1: 6 días falla, 5 pasa', () => {
    expect(() => assertIssueDateInWindow(daysAgo(6), 1, today)).toThrow(ArcaValidationError);
    expect(() => assertIssueDateInWindow(daysAgo(5), 1, today)).not.toThrow();
  });
  it('concepto 2: 10 días pasa', () => {
    expect(() => assertIssueDateInWindow(daysAgo(10), 2, today)).not.toThrow();
  });
});

describe('buildWsfeVoucher', () => {
  it('Factura A con dos alícuotas', () => {
    const v = buildWsfeVoucher(base(), today);
    expect(v.Iva).toHaveLength(2);
    expect(v.ImpNeto).toBe(v.Iva!.reduce((a, i) => a + i.BaseImp, 0));
    expect(v.ImpIVA).toBe(42);
    expect(v.ImpTotal).toBe(v.ImpTotConc + v.ImpNeto + v.ImpOpEx + v.ImpIVA + v.ImpTrib);
    expect(v).toMatchObject({ CbteTipo: 1, CbteDesde: 15, CbteHasta: 15, CondicionIVAReceptorId: 1, MonId: 'PES', MonCotiz: 1, CbteFch: '20261222' });
  });

  it('Factura C sin Iva', () => {
    const v = buildWsfeVoucher(
      base({
        voucherType: 'FACTURA_C',
        lines: [{ vatRate: 0, subtotal: 500, vatAmount: 0, productType: 'PRODUCT' }],
        netTaxed: 500,
        vatAmount: 0,
        total: 500,
        perceptions: [{ type: 'IIBB', rate: 3, base: 100, amount: 3, jurisdiction: null }],
      }),
      today,
    );
    expect(v.Iva).toBeUndefined();
    expect(v.ImpIVA).toBe(0);
    expect(v.ImpNeto).toBe(497);
    expect(v.ImpTotal).toBe(500);
  });

  it('ajusta el centavo de redondeo en la alícuota de mayor base', () => {
    const v = buildWsfeVoucher(
      base({
        lines: [
          { vatRate: 21, subtotal: 100.01, vatAmount: 21, productType: 'PRODUCT' },
          { vatRate: 10.5, subtotal: 50, vatAmount: 5.25, productType: 'PRODUCT' },
        ],
        netTaxed: 150.01,
        vatAmount: 26.26,
        total: 176.27,
      }),
      today,
    );
    expect(v.ImpIVA).toBe(26.26);
    expect(v.Iva![0].Importe).toBe(21.01);
    expect(v.ImpTotal).toBe(176.27);
  });

  it('NC B con comprobante asociado', () => {
    const v = buildWsfeVoucher(
      base({
        voucherType: 'NOTA_CREDITO_B',
        associated: { voucherType: 'FACTURA_B', pointOfSale: 1, number: 7, issueDate: arDay(2026, 11, 1), cuit: '20-11111111-2' },
      }),
      today,
    );
    expect(v.CbtesAsoc).toEqual([{ Tipo: 6, PtoVta: 1, Nro: 7, Cuit: '20111111112', CbteFch: '20261201' }]);
  });

  it('NC sin asociado falla', () => {
    expect(() => buildWsfeVoucher(base({ voucherType: 'NOTA_CREDITO_B' }), today)).toThrow(/requiere la factura original/);
  });

  it('percepción IIBB como tributo', () => {
    const v = buildWsfeVoucher(
      base({
        total: 351,
        perceptions: [{ type: 'IIBB', rate: 3, base: 300, amount: 9, jurisdiction: 'Buenos Aires' }],
      }),
      today,
    );
    expect(v.Tributos![0].Id).toBe(7);
    expect(v.ImpTrib).toBe(9);
    expect(v.ImpTotal).toBe(351);
  });

  it('concepto 2 informa fechas de servicio', () => {
    const v = buildWsfeVoucher(
      base({
        lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, productType: 'SERVICE' }],
        netTaxed: 100,
        vatAmount: 21,
        total: 121,
        dueDate: arDay(2027, 0, 10),
      }),
      today,
    );
    expect(v.Concepto).toBe(2);
    expect(v.FchServDesde).toBe('20261222');
    expect(v.FchServHasta).toBe('20261222');
    expect(v.FchVtoPago).toBe('20270110');
  });

  it('consumidor final sin documento sobre el umbral falla', () => {
    expect(() =>
      buildWsfeVoucher(
        base({
          voucherType: 'FACTURA_B',
          customer: { taxId: null, taxCondition: 'CONSUMIDOR_FINAL' },
          lines: [{ vatRate: 21, subtotal: ARCA_CF_IDENTIFICATION_THRESHOLD, vatAmount: 0, productType: 'PRODUCT' }],
          netTaxed: ARCA_CF_IDENTIFICATION_THRESHOLD,
          vatAmount: 0,
          total: ARCA_CF_IDENTIFICATION_THRESHOLD,
        }),
        today,
      ),
    ).toThrow(/identificar al consumidor final/);
  });

  it('descuento global: reparte el encabezado entre alícuotas', () => {
    // líneas antes del descuento: 100 al 21% y 200 al 10,5%; encabezado con 10% off
    const v = buildWsfeVoucher(
      base({ netTaxed: 270, vatAmount: 37.8, total: 307.8 }),
      today,
    );
    expect(v.Iva!.reduce((a, i) => a + i.BaseImp, 0)).toBeCloseTo(270, 2);
    expect(v.Iva!.reduce((a, i) => a + i.Importe, 0)).toBeCloseTo(37.8, 2);
    expect(v.Iva).toEqual([
      { Id: 5, BaseImp: 90, Importe: 18.9 },
      { Id: 4, BaseImp: 180, Importe: 18.9 },
    ]);
    expect(v.ImpNeto).toBe(270);
    expect(v.ImpIVA).toBe(37.8);
    expect(v.ImpTotal).toBe(307.8);
  });

  it('muchas líneas: la diferencia de redondeo no bloquea', () => {
    const lines = Array.from({ length: 7 }, () => ({
      vatRate: 21,
      subtotal: 10.01,
      vatAmount: 2.1,
      productType: 'PRODUCT' as const,
    }));
    const v = buildWsfeVoucher(
      base({ lines, netTaxed: 70.07, vatAmount: 14.73, total: 84.8 }),
      today,
    );
    expect(v.ImpIVA).toBe(14.73);
    expect(v.Iva![0].Importe).toBe(14.73);
    expect(v.ImpNeto).toBe(70.07);
  });

  it('Factura B con importes separados', () => {
    const v = buildWsfeVoucher(
      base({
        voucherType: 'FACTURA_B',
        customer: { taxId: null, taxCondition: 'CONSUMIDOR_FINAL' },
        lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, productType: 'PRODUCT' }],
        netTaxed: 100,
        vatAmount: 21,
        total: 121,
      }),
      today,
    );
    expect(v.ImpNeto).toBe(100);
    expect(v.ImpIVA).toBe(21);
    expect(v.ImpTotal).toBe(121);
  });

  it('total del encabezado inconsistente falla', () => {
    expect(() => buildWsfeVoucher(base({ total: 342.05 }), today)).toThrow(ArcaValidationError);
  });

  it('gravado sin líneas falla', () => {
    expect(() => buildWsfeVoucher(base({ lines: [] }), today)).toThrow(ArcaValidationError);
  });

  it('concepto 2 con vencimiento anterior a la emisión falla', () => {
    expect(() =>
      buildWsfeVoucher(
        base({
          lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, productType: 'SERVICE' }],
          netTaxed: 100,
          vatAmount: 21,
          total: 121,
          dueDate: arDay(2026, 11, 20),
        }),
        today,
      ),
    ).toThrow(/vencimiento no puede ser anterior/);
  });

  it('RECIBO no es comprobante electrónico', () => {
    expect(() => buildWsfeVoucher(base({ voucherType: 'RECIBO' }), today)).toThrow(ArcaValidationError);
  });

  it('el IVA nunca cae en la alícuota 0% (descuento global con líneas mixtas)', () => {
    const v = buildWsfeVoucher(
      base({
        lines: [
          { vatRate: 0, subtotal: 1000, vatAmount: 0, productType: 'PRODUCT' },
          { vatRate: 21, subtotal: 33.33, vatAmount: 7, productType: 'PRODUCT' },
        ],
        netTaxed: 930.0,
        vatAmount: 6.5,
        total: 936.5,
      }),
      today,
    );
    // dos alícuotas con IVA: el redondeo deja un centavo que no puede ir al 0%
    const w = buildWsfeVoucher(
      base({
        lines: [
          { vatRate: 0, subtotal: 1000, vatAmount: 0, productType: 'PRODUCT' },
          { vatRate: 21, subtotal: 5, vatAmount: 1, productType: 'PRODUCT' },
          { vatRate: 10.5, subtotal: 4, vatAmount: 1, productType: 'PRODUCT' },
        ],
        netTaxed: 1009,
        vatAmount: 1.01,
        total: 1010.01,
      }),
      today,
    );
    expect(w.Iva!.find((i) => i.Id === 3)!.Importe).toBe(0);
    expect(w.Iva!.reduce((a, i) => a + i.Importe, 0)).toBeCloseTo(1.01, 2);
    expect(w.ImpIVA).toBe(1.01);
    const zero = v.Iva!.find((i) => i.Id === 3)!;
    const rate21 = v.Iva!.find((i) => i.Id === 5)!;
    expect(zero.Importe).toBe(0);
    expect(rate21.Importe).toBe(6.5);
    expect(v.ImpIVA).toBe(6.5);
    expect(v.Iva!.reduce((a, i) => a + i.BaseImp, 0)).toBeCloseTo(930, 2);
  });

  it('IVA > 0 con solo líneas al 0% falla', () => {
    expect(() =>
      buildWsfeVoucher(
        base({
          lines: [{ vatRate: 0, subtotal: 100, vatAmount: 0, productType: 'PRODUCT' }],
          netTaxed: 100,
          vatAmount: 21,
          total: 121,
        }),
        today,
      ),
    ).toThrow(ArcaValidationError);
  });
});

describe('fechas en el huso fijo de Argentina (independiente de la zona del servidor)', () => {
  // 22/12 23:30 en Argentina = 23/12 02:30 UTC
  const lateNight = new Date('2026-12-23T02:30:00.000Z');

  it('CbteFch, FchServDesde/Hasta y FchVtoPago usan el día argentino', () => {
    const v = buildWsfeVoucher(
      base({
        issueDate: lateNight,
        dueDate: new Date('2027-01-11T01:00:00.000Z'), // 10/01 22:00 en Argentina
        lines: [{ vatRate: 21, subtotal: 100, vatAmount: 21, productType: 'SERVICE' }],
        netTaxed: 100,
        vatAmount: 21,
        total: 121,
      }),
      lateNight,
    );
    expect(v.CbteFch).toBe('20261222');
    expect(v.FchServDesde).toBe('20261222');
    expect(v.FchServHasta).toBe('20261222');
    expect(v.FchVtoPago).toBe('20270110');
  });

  it('la ventana cuenta días argentinos: "hoy" es el día argentino', () => {
    const issueDate = new Date('2026-12-22T15:00:00.000Z'); // 22/12 en Argentina
    const today = new Date('2026-12-28T02:00:00.000Z'); // 27/12 23:00 en Argentina (28/12 en UTC)
    expect(() => assertIssueDateInWindow(issueDate, 1, today)).not.toThrow();
    expect(() => assertIssueDateInWindow(issueDate, 1, new Date('2026-12-28T04:00:00.000Z'))).toThrow(ArcaValidationError);
  });
});
