import moment from 'moment';
import type { CrmActivityType, Currency } from '@/generated/prisma/enums';
import { REPORT_TREND_MONTHS } from './constants';

// Módulo puro: lo importan client components, sin server-only ni cliente Prisma.

const KEY_FORMAT = 'YYYY-MM-DD';

export type PeriodPreset = 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'range';

/** Período con claves de día argentino, extremos inclusive. */
export type Period = { from: string; to: string };

function monthPeriod(anchor: moment.Moment): Period {
  return {
    from: anchor.clone().startOf('month').format(KEY_FORMAT),
    to: anchor.clone().endOf('month').format(KEY_FORMAT),
  };
}

function toMoment(key: string): moment.Moment {
  return moment.utc(key, KEY_FORMAT);
}

export function resolvePeriod(preset: PeriodPreset, today: string, range?: Period): Period {
  const now = toMoment(today);
  switch (preset) {
    case 'this_month':
      return monthPeriod(now);
    case 'last_month':
      return monthPeriod(now.clone().subtract(1, 'month'));
    case 'this_quarter':
      return {
        from: now.clone().startOf('quarter').format(KEY_FORMAT),
        to: now.clone().endOf('quarter').format(KEY_FORMAT),
      };
    case 'this_year':
      return {
        from: now.clone().startOf('year').format(KEY_FORMAT),
        to: now.clone().endOf('year').format(KEY_FORMAT),
      };
    case 'range':
      if (!range) return monthPeriod(now);
      return range.from <= range.to ? { ...range } : { from: range.to, to: range.from };
  }
}

/** Período anterior de igual largo: mes/trimestre/año calendario anterior; rango: los mismos días inmediatamente antes. */
export function previousPeriod(preset: PeriodPreset, period: Period): Period {
  const from = toMoment(period.from);
  switch (preset) {
    case 'this_month':
    case 'last_month':
      return monthPeriod(from.clone().subtract(1, 'month'));
    case 'this_quarter': {
      const start = from.clone().subtract(1, 'quarter').startOf('quarter');
      return { from: start.format(KEY_FORMAT), to: start.clone().endOf('quarter').format(KEY_FORMAT) };
    }
    case 'this_year': {
      const start = from.clone().subtract(1, 'year').startOf('year');
      return { from: start.format(KEY_FORMAT), to: start.clone().endOf('year').format(KEY_FORMAT) };
    }
    case 'range': {
      const days = daysBetweenKeys(period.from, period.to) + 1;
      return {
        from: from.clone().subtract(days, 'days').format(KEY_FORMAT),
        to: from.clone().subtract(1, 'day').format(KEY_FORMAT),
      };
    }
  }
}

/** Las claves 'YYYY-MM-DD' se comparan como texto. */
export function inPeriod(key: string, period: Period): boolean {
  return key >= period.from && key <= period.to;
}

/** Los REPORT_TREND_MONTHS meses calendario que terminan en el mes de `period.to`, del más viejo al más nuevo. */
export function trendMonths(period: Period): Period[] {
  const last = toMoment(period.to).startOf('month');
  const months: Period[] = [];
  for (let i = REPORT_TREND_MONTHS - 1; i >= 0; i--) {
    months.push(monthPeriod(last.clone().subtract(i, 'months')));
  }
  return months;
}

/** Días de calendario entre dos claves (negativo si `toKey` es anterior). */
export function daysBetweenKeys(fromKey: string, toKey: string): number {
  return toMoment(toKey).diff(toMoment(fromKey), 'days');
}

export type IndicatorId =
  | 'quotes_created'
  | 'quotes_sent'
  | 'emails_sent'
  | 'calls'
  | 'meetings'
  | 'visits'
  | 'whatsapps'
  | 'total_actions'
  | 'commitments_done'
  | 'opportunities_created'
  | 'leads_unattended'
  | 'opportunities_stalled'
  | 'commitments_overdue'
  | 'quotes_no_reply'
  | 'emails_no_reply'
  | 'won'
  | 'lost'
  | 'won_amount'
  | 'close_rate'
  | 'leads_converted'
  | 'loss_reasons'
  | 'renewals_won'
  | 'renewals_lost'
  | 'renewed_amount'
  | 'actions_per_won'
  | 'actions_per_conversion'
  | 'days_to_win';

export type IndicatorBlock = 'action' | 'unattended' | 'results' | 'efficiency';

export type IndicatorDef = {
  label: string;
  block: IndicatorBlock;
  /** 'period' compara contra el período anterior; 'snapshot' es una foto de hoy. */
  kind: 'period' | 'snapshot';
  value: 'count' | 'money' | 'percent' | 'average' | 'breakdown';
  /** Marcado con ★ en el catálogo del spec: viene elegido por defecto. */
  isDefault: boolean;
};

export const INDICATOR_BLOCK_LABELS: Record<IndicatorBlock, string> = {
  action: 'Acción',
  unattended: 'Sin seguimiento',
  results: 'Resultados',
  efficiency: 'Eficiencia',
};

export const INDICATORS: Record<IndicatorId, IndicatorDef> = {
  quotes_created: { label: 'Presupuestos creados', block: 'action', kind: 'period', value: 'count', isDefault: true },
  quotes_sent: { label: 'Presupuestos enviados', block: 'action', kind: 'period', value: 'count', isDefault: true },
  emails_sent: { label: 'Mails enviados', block: 'action', kind: 'period', value: 'count', isDefault: true },
  calls: { label: 'Llamadas', block: 'action', kind: 'period', value: 'count', isDefault: true },
  meetings: { label: 'Reuniones', block: 'action', kind: 'period', value: 'count', isDefault: true },
  visits: { label: 'Visitas', block: 'action', kind: 'period', value: 'count', isDefault: true },
  whatsapps: { label: 'WhatsApp', block: 'action', kind: 'period', value: 'count', isDefault: true },
  total_actions: { label: 'Acciones totales', block: 'action', kind: 'period', value: 'count', isDefault: false },
  commitments_done: { label: 'Compromisos cumplidos', block: 'action', kind: 'period', value: 'count', isDefault: false },
  opportunities_created: {
    label: 'Oportunidades creadas',
    block: 'action',
    kind: 'period',
    value: 'count',
    isDefault: false,
  },
  leads_unattended: {
    label: 'Leads sin seguimiento',
    block: 'unattended',
    kind: 'snapshot',
    value: 'count',
    isDefault: true,
  },
  opportunities_stalled: {
    label: 'Oportunidades trabadas',
    block: 'unattended',
    kind: 'snapshot',
    value: 'count',
    isDefault: true,
  },
  commitments_overdue: {
    label: 'Compromisos vencidos',
    block: 'unattended',
    kind: 'snapshot',
    value: 'count',
    isDefault: true,
  },
  quotes_no_reply: {
    label: 'Presupuestos sin respuesta',
    block: 'unattended',
    kind: 'snapshot',
    value: 'count',
    isDefault: false,
  },
  emails_no_reply: {
    label: 'Mails sin respuesta',
    block: 'unattended',
    kind: 'snapshot',
    value: 'count',
    isDefault: false,
  },
  won: { label: 'Oportunidades ganadas', block: 'results', kind: 'period', value: 'count', isDefault: true },
  lost: { label: 'Oportunidades perdidas', block: 'results', kind: 'period', value: 'count', isDefault: true },
  won_amount: { label: 'Monto ganado', block: 'results', kind: 'period', value: 'money', isDefault: true },
  close_rate: { label: 'Tasa de cierre', block: 'results', kind: 'period', value: 'percent', isDefault: false },
  leads_converted: { label: 'Leads convertidos', block: 'results', kind: 'period', value: 'count', isDefault: true },
  loss_reasons: { label: 'Motivos de pérdida', block: 'results', kind: 'period', value: 'breakdown', isDefault: false },
  renewals_won: { label: 'Renovaciones ganadas', block: 'results', kind: 'period', value: 'count', isDefault: false },
  renewals_lost: { label: 'Renovaciones perdidas', block: 'results', kind: 'period', value: 'count', isDefault: false },
  renewed_amount: { label: 'Monto renovado', block: 'results', kind: 'period', value: 'money', isDefault: false },
  actions_per_won: {
    label: 'Acciones por negocio ganado',
    block: 'efficiency',
    kind: 'period',
    value: 'average',
    isDefault: true,
  },
  actions_per_conversion: {
    label: 'Acciones por lead convertido',
    block: 'efficiency',
    kind: 'period',
    value: 'average',
    isDefault: false,
  },
  days_to_win: { label: 'Días para ganar', block: 'efficiency', kind: 'period', value: 'average', isDefault: false },
};

export const INDICATOR_IDS = Object.keys(INDICATORS) as IndicatorId[];

export const DEFAULT_INDICATOR_IDS: IndicatorId[] = INDICATOR_IDS.filter((id) => INDICATORS[id].isDefault);

const CURRENCY_ORDER: Currency[] = ['ARS', 'USD'];

/** Las monedas desconocidas van después de las conocidas. */
const currencyRank = (currency: Currency): number => {
  const idx = CURRENCY_ORDER.indexOf(currency);
  return idx === -1 ? 99 : idx;
};

/** Suma por moneda, sin mezclar. Ignora montos nulos; una entrada por moneda presente, ARS primero. */
export function sumByCurrency(rows: { amount: number | null; currency: Currency }[]): { currency: Currency; amount: number }[] {
  const totals = new Map<Currency, number>();
  for (const row of rows) {
    if (row.amount === null) continue;
    totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amount);
  }
  return [...totals.entries()]
    .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => currencyRank(a.currency) - currencyRank(b.currency));
}

/** Promedio con 1 decimal; null si no hay valores. */
export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.round(mean * 10) / 10;
}

/** Porcentaje (0–100, 1 decimal) de `part` sobre `total`; null si no hay base. */
export function rate(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

const MANUAL_SALES_TYPES: CrmActivityType[] = ['CALL', 'MEETING', 'VISIT', 'WHATSAPP', 'EMAIL'];

/** Acciones de venta hasta `until`: acciones manuales (no NOTE ni SYSTEM) + mails enviados + presupuestos enviados. */
export function countSalesActions(input: {
  activities: { type: CrmActivityType; occurredAt: Date }[];
  emailsSentAt: Date[];
  quoteSentAt: Date[];
  until: Date;
}): number {
  const limit = input.until.getTime();
  const onTime = (d: Date) => d.getTime() <= limit;
  return (
    input.activities.filter((a) => MANUAL_SALES_TYPES.includes(a.type) && onTime(a.occurredAt)).length +
    input.emailsSentAt.filter(onTime).length +
    input.quoteSentAt.filter(onTime).length
  );
}
