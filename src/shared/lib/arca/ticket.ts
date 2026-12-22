/** Margen de seguridad: un TA que vence en menos de 10 minutos se considera vencido. */
export const TA_REFRESH_MARGIN_MS = 10 * 60 * 1000;

/**
 * Indica si un Ticket de Acceso (WSAA) guardado todavía se puede usar.
 * Módulo puro (sin 'server-only') para poder testearlo directamente.
 */
export function isTicketUsable(expiry: Date | null, now: Date): boolean {
  if (!expiry) return false;
  return expiry.getTime() - TA_REFRESH_MARGIN_MS > now.getTime();
}
