import { describe, expect, it } from 'vitest';
import { pickPrimaryContact } from './primary-contact';

describe('pickPrimaryContact', () => {
  it('devuelve el contacto principal activo', () => {
    const first = { id: 'a', isPrimary: false, isActive: true };
    const second = { id: 'b', isPrimary: true, isActive: true };
    expect(pickPrimaryContact([first, second])).toBe(second);
  });

  it('sin principal activo devuelve el primer activo', () => {
    const inactivePrimary = { id: 'a', isPrimary: true, isActive: false };
    const first = { id: 'b', isPrimary: false, isActive: true };
    const second = { id: 'c', isPrimary: false, isActive: true };
    expect(pickPrimaryContact([inactivePrimary, first, second])).toBe(first);
  });

  it('si todos están inactivos devuelve null', () => {
    expect(
      pickPrimaryContact([
        { isPrimary: true, isActive: false },
        { isPrimary: false, isActive: false },
      ])
    ).toBeNull();
  });

  it('con lista vacía devuelve null', () => {
    expect(pickPrimaryContact([])).toBeNull();
  });
});
