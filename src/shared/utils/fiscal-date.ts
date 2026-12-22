import moment from 'moment';

/**
 * Fecha de emisión de un comprobante: el día calendario local a las 12:00 (mismo criterio que
 * DateInput). Guardarla al mediodía evita que un desfase de zona horaria (servidor en UTC,
 * conversiones a ISO) la corra al día anterior o al siguiente al informarla a ARCA o al PDF.
 * Sin argumento usa hoy. No modifica la fecha recibida.
 */
export function toFiscalDate(date: Date | string = new Date()): Date {
  return moment(date).hour(12).minute(0).second(0).millisecond(0).toDate();
}
