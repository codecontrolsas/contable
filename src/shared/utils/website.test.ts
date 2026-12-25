import { describe, expect, it } from 'vitest';

import { normalizeWebsite, websiteLabel } from './website';

describe('normalizeWebsite', () => {
  it.each([
    ['empresa.com', 'https://empresa.com'],
    ['  www.empresa.com.ar/contacto ', 'https://www.empresa.com.ar/contacto'],
    ['http://empresa.com', 'http://empresa.com'],
    ['HTTPS://empresa.com/', 'HTTPS://empresa.com/'],
  ])('%s → %s', (input, expected) => expect(normalizeWebsite(input)).toBe(expected));

  it.each(['', '   ', null, undefined])('vacío (%s) → null', (input) => expect(normalizeWebsite(input)).toBeNull());

  it.each(['empresa', 'mi empresa.com', 'javascript:alert(1)', 'javascript://empresa.com/%0aalert(1)', 'ftp://empresa.com', 'info@empresa.com'])(
    '%s no es una web válida',
    (input) => expect(normalizeWebsite(input)).toBeUndefined()
  );
});

it('websiteLabel saca el protocolo y la barra final', () => {
  expect(websiteLabel('https://www.empresa.com/')).toBe('www.empresa.com');
});
