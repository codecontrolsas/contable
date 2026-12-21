import { describe, expect, it } from 'vitest';
import { formatMovementQuantity, netMovementReversals, quantitiesToDiscount } from './stock-movements';

describe('quantitiesToDiscount', () => {
  it('descuenta la línea completa si no hay remitos', () => {
    expect(quantitiesToDiscount([{ productId: 'a', quantity: 5 }], [])).toEqual([5]);
  });

  it('no descuenta lo que ya salió con un remito', () => {
    expect(quantitiesToDiscount([{ productId: 'a', quantity: 5 }], [{ productId: 'a', quantity: 5 }])).toEqual([0]);
  });

  it('descuenta sólo lo que excede al remito', () => {
    expect(quantitiesToDiscount([{ productId: 'a', quantity: 8 }], [{ productId: 'a', quantity: 5 }])).toEqual([3]);
  });

  it('reparte lo entregado entre varias líneas del mismo producto', () => {
    expect(
      quantitiesToDiscount(
        [
          { productId: 'a', quantity: 3 },
          { productId: 'b', quantity: 2 },
          { productId: 'a', quantity: 4 },
        ],
        [
          { productId: 'a', quantity: 2 },
          { productId: 'a', quantity: 3 },
        ]
      )
    ).toEqual([0, 2, 2]);
  });

  it('no arrastra error de punto flotante en cantidades con decimales', () => {
    expect(quantitiesToDiscount([{ productId: 'a', quantity: 0.3 }], [{ productId: 'a', quantity: 0.1 }])).toEqual([0.2]);
  });
});

describe('netMovementReversals', () => {
  it('una venta (salida) vuelve como entrada al mismo almacén', () => {
    expect(netMovementReversals([{ warehouseId: 'w1', productId: 'a', quantity: -5 }])).toEqual([
      { warehouseId: 'w1', productId: 'a', quantity: 5 },
    ]);
  });

  it('una nota de crédito (entrada) vuelve como salida', () => {
    expect(netMovementReversals([{ warehouseId: 'w1', productId: 'a', quantity: 2 }])).toEqual([
      { warehouseId: 'w1', productId: 'a', quantity: -2 },
    ]);
  });

  it('agrupa por almacén y producto', () => {
    expect(
      netMovementReversals([
        { warehouseId: 'w1', productId: 'a', quantity: -5 },
        { warehouseId: 'w1', productId: 'a', quantity: -1 },
        { warehouseId: 'w2', productId: 'a', quantity: -3 },
      ])
    ).toEqual([
      { warehouseId: 'w1', productId: 'a', quantity: 6 },
      { warehouseId: 'w2', productId: 'a', quantity: 3 },
    ]);
  });

  it('omite lo que ya está compensado', () => {
    expect(
      netMovementReversals([
        { warehouseId: 'w1', productId: 'a', quantity: -5 },
        { warehouseId: 'w1', productId: 'a', quantity: 5 },
      ])
    ).toEqual([]);
  });
});

describe('formatMovementQuantity', () => {
  it('muestra un solo signo, el de la cantidad', () => {
    expect(formatMovementQuantity(-5)).toBe('-5');
    expect(formatMovementQuantity(5)).toBe('+5');
    expect(formatMovementQuantity(0)).toBe('0');
  });
});
