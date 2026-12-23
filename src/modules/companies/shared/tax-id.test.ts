import { describe, expect, it } from 'vitest';

import { INVALID_CUIT_MESSAGE, normalizeCompanyTaxId } from './tax-id';

describe('normalizeCompanyTaxId', () => {
  it('vacío es válido y queda sin identificación (null)', () => {
    expect(normalizeCompanyTaxId('', 'Argentina')).toEqual({ ok: true, value: null });
    expect(normalizeCompanyTaxId(undefined, 'Argentina')).toEqual({ ok: true, value: null });
    expect(normalizeCompanyTaxId('   ', undefined)).toEqual({ ok: true, value: null });
  });

  it('en Argentina guarda el CUIT con guiones, venga como venga', () => {
    expect(normalizeCompanyTaxId('30718578481', 'Argentina')).toEqual({ ok: true, value: '30-71857848-1' });
    expect(normalizeCompanyTaxId('30.71857848-1', 'Argentina')).toEqual({ ok: true, value: '30-71857848-1' });
  });

  it('sin país, con "AR" o "República Argentina" se trata como Argentina', () => {
    expect(normalizeCompanyTaxId('3071857848', undefined)).toEqual({ ok: false, error: INVALID_CUIT_MESSAGE });
    expect(normalizeCompanyTaxId('3071857848', 'AR')).toEqual({ ok: false, error: INVALID_CUIT_MESSAGE });
    expect(normalizeCompanyTaxId('3071857848', 'República Argentina')).toEqual({
      ok: false,
      error: INVALID_CUIT_MESSAGE,
    });
  });

  it('en Argentina rechaza 10 dígitos o un verificador incorrecto', () => {
    expect(normalizeCompanyTaxId('3071857848', 'Argentina')).toEqual({ ok: false, error: INVALID_CUIT_MESSAGE });
    expect(normalizeCompanyTaxId('30-71857848-2', 'argentina')).toEqual({ ok: false, error: INVALID_CUIT_MESSAGE });
  });

  it('en otro país guarda la identificación tal cual', () => {
    expect(normalizeCompanyTaxId(' 76.123.456-7 ', 'Chile')).toEqual({ ok: true, value: '76.123.456-7' });
  });
});
