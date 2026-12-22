/** Estado ARCA de una factura de venta, para la lista y el detalle. */
export type ArcaStatus = 'AUTHORIZED' | 'HOMOLOGATION' | 'DRAFT' | null;

interface ArcaStatusInput {
  status: string;
  cae: string | null;
  afipEnabled: boolean;
  /** Ambiente de ARCA que dio el CAE (null = CAE cargado a mano) */
  arcaEnvironment?: string | null;
}

/**
 * - Con CAE: 'AUTHORIZED' (también si está anulada); 'HOMOLOGATION' si el CAE lo dio el ambiente
 *   de homologación (no tiene validez fiscal).
 * - Sin CAE en un punto de venta electrónico: 'DRAFT' solo si sigue en borrador; confirmada
 *   antes de que el punto de venta fuera electrónico no tiene estado ARCA.
 * - Punto de venta manual: sin estado.
 */
export function getArcaStatus({ status, cae, afipEnabled, arcaEnvironment }: ArcaStatusInput): ArcaStatus {
  if (cae) return arcaEnvironment === 'HOMOLOGACION' ? 'HOMOLOGATION' : 'AUTHORIZED';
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
