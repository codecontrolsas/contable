/**
 * Numeración de un borrador de factura según el punto de venta.
 * - Electrónico (afipEnabled): ARCA asigna el número al confirmar, el borrador queda sin número.
 * - Manual: último número + 1 (comportamiento histórico).
 */
export function resolveDraftNumbering(
  pos: { number: number; afipEnabled: boolean },
  lastNumber: number | null
): { number: number | null; fullNumber: string } {
  const posLabel = pos.number.toString().padStart(4, '0');
  if (pos.afipEnabled) return { number: null, fullNumber: `${posLabel}-BORRADOR` };
  const next = (lastNumber ?? 0) + 1;
  return { number: next, fullNumber: `${posLabel}-${next.toString().padStart(8, '0')}` };
}
