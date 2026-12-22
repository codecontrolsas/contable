import { describe, expect, it } from 'vitest';

import { buildPadronPatch, type PadronData } from './padron-fill';

const data: PadronData = {
  legalName: 'ACME SA',
  taxCondition: 'RESPONSABLE_INSCRIPTO',
  address: 'AV SIEMPREVIVA 742',
  city: 'ROSARIO',
  province: 'SANTA FE',
  zipCode: '2000',
};

describe('buildPadronPatch', () => {
  it('completa los campos vacíos', () => {
    expect(buildPadronPatch({ name: '', address: '', taxCondition: 'CONSUMIDOR_FINAL' }, data)).toEqual({
      name: 'ACME SA',
      address: 'AV SIEMPREVIVA 742, CP 2000, ROSARIO, SANTA FE',
      taxCondition: 'RESPONSABLE_INSCRIPTO',
    });
  });

  it('no pisa lo que el usuario ya escribió', () => {
    expect(
      buildPadronPatch({ name: 'Mi nombre', address: 'Calle 1', taxCondition: 'EXENTO' }, data)
    ).toEqual({});
  });

  it('sin domicilio en el padrón no toca la dirección', () => {
    expect(buildPadronPatch({ address: '' }, { ...data, address: undefined }).address).toBeUndefined();
  });
});
