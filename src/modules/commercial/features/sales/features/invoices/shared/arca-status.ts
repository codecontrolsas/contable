/** Estado ARCA de una factura de venta, para la lista y el detalle. */
export type ArcaStatus = 'AUTHORIZED' | 'DRAFT' | null;

interface ArcaStatusInput {
  status: string;
  cae: string | null;
  afipEnabled: boolean;
}

/**
 * - Con CAE: 'AUTHORIZED' (también si está anulada).
 * - Sin CAE en un punto de venta electrónico: 'DRAFT' solo si sigue en borrador; confirmada
 *   antes de que el punto de venta fuera electrónico no tiene estado ARCA.
 * - Punto de venta manual: sin estado.
 */
export function getArcaStatus({ status, cae, afipEnabled }: ArcaStatusInput): ArcaStatus {
  if (cae) return 'AUTHORIZED';
  if (afipEnabled && status === 'DRAFT') return 'DRAFT';
  return null;
}

/** Al confirmar, la factura va a ARCA solo si el punto de venta es electrónico y todavía no tiene CAE. */
export function willAuthorizeWithArca({ cae, afipEnabled }: Pick<ArcaStatusInput, 'cae' | 'afipEnabled'>): boolean {
  return afipEnabled && !cae;
}

/** El comprobante autorizado por ARCA no se anula: se corrige con una nota de crédito. */
export function canCancelInvoice({ status, cae }: Pick<ArcaStatusInput, 'status' | 'cae'>): boolean {
  if (status === 'CANCELLED') return false;
  return !(status !== 'DRAFT' && cae);
}
