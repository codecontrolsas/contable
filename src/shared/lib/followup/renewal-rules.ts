import moment from 'moment';
import { RENEWAL_NOTICE_DAYS } from './constants';
import { addDaysKey } from './dates';

/** El abono entra en la ventana de renovación si vence dentro de RENEWAL_NOTICE_DAYS (o ya venció). */
export function isInRenewalWindow(endKey: string, today: string): boolean {
  return endKey <= addDaysKey(today, RENEWAL_NOTICE_DAYS);
}

/** Período siguiente de un abono: arranca en el vencimiento y dura años calendario hasta superar hoy. */
export function renewedPeriod(endKey: string, today: string): { startKey: string; endKey: string } {
  const start = moment.utc(endKey, 'YYYY-MM-DD');
  let years = 1;
  let end = start.clone().add(years, 'years');
  while (end.format('YYYY-MM-DD') < today) {
    years += 1;
    end = start.clone().add(years, 'years');
  }
  return { startKey: endKey, endKey: end.format('YYYY-MM-DD') };
}

/** Nombre de la oportunidad de renovación; el año es el del vencimiento que se renueva. */
export function renewalOpportunityName(subscriptionName: string, endKey: string): string {
  return `Renovación — ${subscriptionName} ${endKey.slice(0, 4)}`;
}
