import moment from 'moment';
import { formatFiscalDate } from '@/shared/utils/fiscal-date';
import { UPCOMING_DAYS } from './constants';

export type DueBucket = 'overdue' | 'today' | 'upcoming' | 'later';

/** El día de Argentina como 'YYYY-MM-DD'. */
export function todayKey(now: Date = new Date()): string {
  return formatFiscalDate(now, 'YYYY-MM-DD');
}

/** Clave 'YYYY-MM-DD' de un valor @db.Date (guardado a medianoche UTC). */
export function dateKey(d: Date): string {
  return moment.utc(d).format('YYYY-MM-DD');
}

/** Date a medianoche UTC para escribir o filtrar columnas @db.Date. */
export function dateFromKey(key: string): Date {
  return new Date(key + 'T00:00:00.000Z');
}

export function addDaysKey(key: string, days: number): string {
  return moment.utc(key, 'YYYY-MM-DD').add(days, 'days').format('YYYY-MM-DD');
}

/** Clasifica un vencimiento respecto de hoy. Las claves ISO se comparan como texto. */
export function classifyDue(dueKey: string, today: string): DueBucket {
  if (dueKey < today) return 'overdue';
  if (dueKey === today) return 'today';
  if (dueKey <= addDaysKey(today, UPCOMING_DAYS)) return 'upcoming';
  return 'later';
}
