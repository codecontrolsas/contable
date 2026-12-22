/**
 * Normaliza el punto de venta de un comprobante: quita ceros a la izquierda y completa a 4 dígitos.
 * '00003', '3' y '0003' → '0003'; '12345' → '12345'. Así una misma factura no se carga dos veces.
 */
export function normalizePointOfSale(value: string): string {
  return value.trim().replace(/^0+/, '').padStart(4, '0');
}
