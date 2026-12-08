import type { CheckStatus, SalesInvoiceStatus } from '@/generated/prisma/enums';

const CHECK_STATUS_TEXT: Record<CheckStatus, string> = {
  PORTFOLIO: 'en cartera',
  DEPOSITED: 'depositado',
  CLEARED: 'acreditado',
  REJECTED: 'rechazado',
  ENDORSED: 'endosado',
  DELIVERED: 'entregado',
  CASHED: 'cobrado',
  VOIDED: 'anulado',
};

/**
 * Estado de una factura de venta según lo cobrado (recibos confirmados + NC aplicadas).
 * Al anular un recibo, una factura puede volver a quedar pendiente.
 */
export function resolveInvoiceStatusByPaidAmount(total: number, paid: number): SalesInvoiceStatus {
  if (paid >= total) return 'PAID';
  if (paid > 0) return 'PARTIAL_PAID';
  return 'CONFIRMED';
}

/**
 * Un recibo con cheques sólo se puede anular si los cheques siguen en cartera
 * (o ya fueron anulados). Si se depositaron o endosaron, primero hay que revertir eso.
 * Devuelve el mensaje de error, o null si no hay bloqueo.
 */
export function getCheckCancellationBlocker(
  checks: Array<{ checkNumber: string; status: CheckStatus }>
): string | null {
  const blocking = checks.filter((check) => check.status !== 'PORTFOLIO' && check.status !== 'VOIDED');
  if (blocking.length === 0) return null;

  const detail = blocking.map((check) => `N° ${check.checkNumber} (${CHECK_STATUS_TEXT[check.status]})`).join(', ');
  return `No se puede anular el recibo: ${blocking.length === 1 ? 'el cheque' : 'los cheques'} ${detail} ya no ${
    blocking.length === 1 ? 'está' : 'están'
  } en cartera. Revertí esa operación desde Tesorería → Cheques antes de anular.`;
}
