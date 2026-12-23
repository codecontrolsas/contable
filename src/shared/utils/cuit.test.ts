import { describe, expect, it } from 'vitest';

import { normalizeCuit } from './cuit';

describe('normalizeCuit', () => {
  it('devuelve los 11 dígitos de un CUIT válido, con o sin guiones', () => {
    expect(normalizeCuit('30-71857848-1')).toBe('30718578481');
    expect(normalizeCuit('30718578481')).toBe('30718578481');
  });

  it('rechaza un CUIT sin dígito verificador (10 dígitos)', () => {
    expect(normalizeCuit('3071857848')).toBeNull();
  });

  it('rechaza un dígito verificador incorrecto', () => {
    expect(normalizeCuit('30-71857848-2')).toBeNull();
  });
});
