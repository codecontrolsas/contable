import { describe, expect, it } from 'vitest';

import { keptPagesText } from './labels';

describe('keptPagesText', () => {
  it('una hoja: singular', () => {
    expect(keptPagesText(1)).toBe('La hoja anterior ya está leída y se conserva.');
  });

  it('varias hojas: plural', () => {
    expect(keptPagesText(3)).toBe('Las 3 hojas anteriores ya están leídas y se conservan.');
  });
});
