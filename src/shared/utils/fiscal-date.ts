import moment from 'moment';

/**
 * Offset de Argentina en minutos. Fijo: el país no aplica horario de verano desde 2009 (mismo
 * criterio que import-dates.ts). Las fechas fiscales (emisión, ARCA, QR) se calculan con este
 * offset y no con la zona del servidor, que puede correr en UTC.
 */
export const ARGENTINA_UTC_OFFSET_MINUTES = -180;

/** El instante visto en el huso de Argentina (sin modificar la fecha recibida). */
function inArgentina(date: Date | string = new Date()) {
  return moment(date).utcOffset(ARGENTINA_UTC_OFFSET_MINUTES);
}

/**
 * Fecha de emisión de un comprobante: el día calendario ARGENTINO de la fecha, a las 12:00 de
 * Argentina (15:00 UTC). Guardarla al mediodía evita que un desfase de zona horaria la corra al
 * día anterior o al siguiente al informarla a ARCA, al PDF o al QR, en cualquier zona del servidor
 * o del navegador. Sin argumento usa el día argentino de hoy. No modifica la fecha recibida.
 */
export function toFiscalDate(date: Date | string = new Date()): Date {
  return inArgentina(date).hour(12).minute(0).second(0).millisecond(0).toDate();
}

/** Formatea una fecha fiscal en el huso de Argentina (CbteFch, QR, PDF). */
export function formatFiscalDate(date: Date | string, format: string): string {
  return inArgentina(date).format(format);
}

/**
 * Lee una fecha que informa ARCA (p. ej. el vencimiento del CAE, 'YYYYMMDD') como el mediodía
 * argentino de ese día, para que se vea igual en cualquier zona.
 */
export function parseFiscalDate(value: string, format = 'YYYYMMDD'): Date {
  return moment
    .utc(value, format, true)
    .utcOffset(ARGENTINA_UTC_OFFSET_MINUTES, true)
    .hour(12)
    .minute(0)
    .second(0)
    .millisecond(0)
    .toDate();
}
