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

const today = new Date(2026, 11, 22);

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
  const daysAgo = (n: number) => new Date(2026, 11, 22 - n);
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
        associated: { voucherType: 'FACTURA_B', pointOfSale: 1, number: 7, issueDate: new Date(2026, 11, 1), cuit: '20-11111111-2' },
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
        vatAmount: 21,
        total: 121,
        dueDate: new Date(2027, 0, 10),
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
          vatAmount: 0,
          total: ARCA_CF_IDENTIFICATION_THRESHOLD,
        }),
        today,
      ),
    ).toThrow(/identificar al consumidor final/);
  });
});
