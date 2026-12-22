import { describe, expect, it } from 'vitest';
import { catalogValues } from './product-fill';

const product = { name: 'Disco de corte', costPrice: 9800, vatRate: 21 };
const read = {
  description: 'Disco impreso',
  unitCost: '33.33',
  vatRate: '10.5',
  printedSubtotal: '100',
};

describe('catalogValues', () => {
  it('en una línea leída conserva lo impreso', () => {
    expect(catalogValues(read, product, true)).toEqual({});
  });

  it('en una línea leída completa solo lo que está vacío', () => {
    expect(catalogValues({ ...read, vatRate: '' }, product, true)).toEqual({ vatRate: '21' });
    expect(catalogValues({ ...read, description: ' ', unitCost: '' }, product, true)).toEqual({
      description: 'Disco de corte',
      unitCost: '9800',
    });
  });

  it('distingue un importe que no se leyó de uno impreso en cero', () => {
    const line = { ...read, unitCost: '0' };
    expect(catalogValues({ ...line, printedSubtotal: undefined }, product, true)).toEqual({
      unitCost: '9800',
    });
    expect(catalogValues({ ...line, printedSubtotal: '0' }, product, true)).toEqual({});
  });

  it('al cambiar de producto reemplaza solo lo que había completado el anterior', () => {
    const line = { description: 'Disco impreso', unitCost: '5000', vatRate: '10.5' };
    expect(catalogValues(line, product, true, { unitCost: '5000' })).toEqual({ unitCost: '9800' });
    // El usuario ya corrigió ese costo: queda el suyo.
    expect(catalogValues(line, product, true, { unitCost: '4000' })).toEqual({});
  });

  it('en una línea cargada a mano toma todo del catálogo', () => {
    expect(catalogValues(read, product, false)).toEqual({
      description: 'Disco de corte',
      unitCost: '9800',
      vatRate: '21',
    });
  });
});
