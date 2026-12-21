/**
 * Reglas de signo de los movimientos de stock.
 * La cantidad se guarda con signo: positiva si entra mercadería, negativa si sale.
 */

const roundQuantity = (value: number) => Math.round(value * 1000) / 1000;

interface ProductQuantity {
  productId: string;
  quantity: number;
}

export interface WarehouseMovement extends ProductQuantity {
  warehouseId: string;
}

/**
 * Cantidad que cada línea de la factura debe descontar del stock.
 * Lo entregado con remitos ya salió del almacén, así que sólo se descuenta el excedente.
 */
export function quantitiesToDiscount(lines: ProductQuantity[], delivered: ProductQuantity[]): number[] {
  const pending = new Map<string, number>();
  for (const { productId, quantity } of delivered) {
    pending.set(productId, (pending.get(productId) ?? 0) + quantity);
  }

  return lines.map(({ productId, quantity }) => {
    const covered = Math.min(quantity, pending.get(productId) ?? 0);
    pending.set(productId, (pending.get(productId) ?? 0) - covered);
    return roundQuantity(quantity - covered);
  });
}

/** Movimientos que dejan sin efecto a los recibidos, agrupados por almacén y producto */
export function netMovementReversals(movements: WarehouseMovement[]): WarehouseMovement[] {
  const net = new Map<string, WarehouseMovement>();
  for (const { warehouseId, productId, quantity } of movements) {
    const key = `${warehouseId}:${productId}`;
    net.set(key, { warehouseId, productId, quantity: (net.get(key)?.quantity ?? 0) - quantity });
  }

  return [...net.values()]
    .map((movement) => ({ ...movement, quantity: roundQuantity(movement.quantity) }))
    .filter((movement) => movement.quantity !== 0);
}

/** Cantidad con su signo, para mostrar en pantalla */
export function formatMovementQuantity(quantity: number): string {
  return `${quantity > 0 ? '+' : ''}${quantity.toLocaleString()}`;
}
