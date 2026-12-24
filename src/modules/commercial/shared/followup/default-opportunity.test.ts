import { describe, expect, it } from 'vitest';
import { pickDefaultOpportunity } from './default-opportunity';

const a = { id: 'a', name: 'Flota 2027' };
const b = { id: 'b', name: 'Repuestos' };

describe('pickDefaultOpportunity', () => {
  it('usa la oportunidad indicada si está en la lista', () => {
    expect(pickDefaultOpportunity([a, b], 'b')).toBe('b');
  });

  it('con la indicada aunque haya una sola, gana la indicada', () => {
    expect(pickDefaultOpportunity([a], 'a')).toBe('a');
  });

  it('sin indicada y con exactamente una, preselecciona esa', () => {
    expect(pickDefaultOpportunity([a])).toBe('a');
    expect(pickDefaultOpportunity([a], null)).toBe('a');
  });

  it('sin indicada y con varias, queda vacío', () => {
    expect(pickDefaultOpportunity([a, b])).toBe('');
  });

  it('sin oportunidades, queda vacío', () => {
    expect(pickDefaultOpportunity([])).toBe('');
  });

  it('ignora una indicada que no está en la lista', () => {
    expect(pickDefaultOpportunity([a, b], 'zzz')).toBe('');
  });
});
