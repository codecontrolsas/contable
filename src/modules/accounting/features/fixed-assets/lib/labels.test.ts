import { describe, expect, it } from 'vitest';

import { formatAssetAmount, getFixedAssetLabel } from './labels';

describe('getFixedAssetLabel', () => {
  const id = '12345678-aaaa-bbbb-cccc-1234567890ab';

  it('usa descripción, después N° interno, después dominio y por último el id corto', () => {
    expect(
      getFixedAssetLabel({ id, description: 'Notebook', internNumber: 'BU-1', domain: 'AA000AA' })
    ).toBe('Notebook');
    expect(
      getFixedAssetLabel({ id, description: null, internNumber: 'BU-1', domain: 'AA000AA' })
    ).toBe('BU-1');
    expect(getFixedAssetLabel({ id, internNumber: null, domain: 'AA000AA' })).toBe('AA000AA');
    expect(getFixedAssetLabel({ id })).toBe('12345678');
  });
});

describe('formatAssetAmount', () => {
  it('formatea en es-AR y muestra "-" sin valor', () => {
    expect(formatAssetAmount(1234.5, 'ARS')).toBe('$ 1.234,50');
    expect(formatAssetAmount(10, 'EUR')).toBe('€ 10,00');
    expect(formatAssetAmount(null)).toBe('-');
  });
});
