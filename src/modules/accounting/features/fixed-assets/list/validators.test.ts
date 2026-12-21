import { describe, expect, it } from 'vitest';

import {
  fixedAssetFormSchema,
  fixedAssetInputSchema,
  formToFixedAssetInput,
  parseAmount,
} from './validators';

const baseForm = {
  description: 'Notebook Dell',
  internNumber: '',
  serie: '',
  acquisitionDate: '',
  price: '',
  currency: 'ARS' as const,
  costCenterId: '',
};

describe('parseAmount', () => {
  it('acepta formato argentino y decimal con punto', () => {
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1234,5')).toBe(1234.5);
    expect(parseAmount('1234.56')).toBe(1234.56);
    expect(parseAmount('1.500')).toBe(1500);
    expect(parseAmount('1.500.000')).toBe(1500000);
  });

  it('devuelve NaN si no es un importe', () => {
    expect(parseAmount('')).toBeNaN();
    expect(parseAmount('abc')).toBeNaN();
  });
});

describe('fixedAssetFormSchema', () => {
  it('exige descripción y rechaza importes inválidos', () => {
    expect(fixedAssetFormSchema.safeParse({ ...baseForm, description: ' ' }).success).toBe(false);
    expect(fixedAssetFormSchema.safeParse({ ...baseForm, price: 'mil' }).success).toBe(false);
    expect(fixedAssetFormSchema.safeParse({ ...baseForm, price: '-1' }).success).toBe(false);
    expect(fixedAssetFormSchema.safeParse({ ...baseForm, price: '850.000,00' }).success).toBe(true);
  });
});

describe('formToFixedAssetInput', () => {
  it('convierte vacíos a null y el importe a número', () => {
    const input = formToFixedAssetInput({
      ...baseForm,
      description: '  Notebook Dell ',
      acquisitionDate: '2026-03-10',
      price: '1.850.000,5',
    });
    expect(input).toEqual({
      description: 'Notebook Dell',
      internNumber: null,
      serie: null,
      acquisitionDate: '2026-03-10',
      price: 1850000.5,
      currency: 'ARS',
      costCenterId: null,
    });
    expect(fixedAssetInputSchema.safeParse(input).success).toBe(true);
  });
});
