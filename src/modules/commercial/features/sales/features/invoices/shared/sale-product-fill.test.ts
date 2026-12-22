import { describe, expect, it } from 'vitest';
import { saleCatalogValues } from './sale-product-fill';

const product = { name: 'Disco de corte', salePrice: 9800, vatRate: 21 };
const read = { description: 'Disco impreso', unitPrice: '33.33', vatRate: '10.5' };

describe('saleCatalogValues', () => {
  it('en una línea leída con precio impreso no pisa el precio ni el IVA', () => {
    expect(saleCatalogValues(read, product, true)).toEqual({});
  });

  it('en una línea leída sin precio toma salePrice', () => {
    expect(saleCatalogValues({ ...read, unitPrice: '' }, product, true)).toEqual({ unitPrice: '9800' });
  });

  it('en una línea leída completa solo lo que está vacío', () => {
    expect(saleCatalogValues({ ...read, description: ' ', vatRate: '' }, product, true)).toEqual({
      description: 'Disco de corte',
      vatRate: '21',
    });
  });

  it('al cambiar de producto reemplaza solo lo que había completado el anterior', () => {
    const line = { description: 'Disco impreso', unitPrice: '5000', vatRate: '10.5' };
    expect(saleCatalogValues(line, product, true, { unitPrice: '5000' })).toEqual({ unitPrice: '9800' });
    expect(saleCatalogValues(line, product, true, { unitPrice: '4000' })).toEqual({});
  });

  it('en una línea cargada a mano toma todo del producto', () => {
    expect(saleCatalogValues(read, product, false)).toEqual({
      description: 'Disco de corte',
      unitPrice: '9800',
      vatRate: '21',
    });
  });
});
