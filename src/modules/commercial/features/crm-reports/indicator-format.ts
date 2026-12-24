import type { IndicatorId } from '@/shared/lib/followup/report-rules';
import type { IndicatorMeasure } from './types';

// Módulo puro: textos de los números de las tarjetas.

const oneDecimal = (n: number) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

export const formatAverage = (n: number | null | undefined) => (n === null || n === undefined ? '—' : oneDecimal(n));

/** Los porcentajes ya vienen 0–100. */
export const formatPercentValue = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${oneDecimal(n)}%`);

/** '+3' / '−2' / '=' (con el signo menos tipográfico). */
export function formatDelta(current: number, previous: number): string {
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return '=';
  const abs = Number.isInteger(diff) ? String(Math.abs(diff)) : oneDecimal(Math.abs(diff));
  return `${diff > 0 ? '+' : '−'}${abs}`;
}

/** Top de un desglose como líneas 'etiqueta · cantidad'; '—' si no hay nada. */
export function formatBreakdown(breakdown: { label: string; count: number }[] | undefined, max = 3): string[] {
  if (!breakdown || breakdown.length === 0) return ['—'];
  return breakdown.slice(0, max).map((b) => `${b.label} · ${b.count}`);
}

const LOWER_IS_BETTER: ReadonlySet<IndicatorId> = new Set<IndicatorId>([
  'lost',
  'renewals_lost',
  'days_to_win',
  'actions_per_won',
  'actions_per_conversion',
]);

export type DeltaTone = 'good' | 'bad' | 'neutral';

/** Una suba no siempre es buena: en perdidas, días para ganar y acciones por negocio, bajar es mejor. */
export function deltaTone(id: IndicatorId, delta: string): DeltaTone {
  if (delta === '=') return 'neutral';
  const up = delta.startsWith('+');
  const good = LOWER_IS_BETTER.has(id) ? !up : up;
  return good ? 'good' : 'bad';
}

/** Variación contra el período anterior; null si el indicador no compara (foto de hoy, dinero, desglose). */
export function deltaLabel(current: IndicatorMeasure, previous: IndicatorMeasure | null | undefined): string | null {
  if (!previous) return null;
  if (current.count !== undefined && previous.count !== undefined) return formatDelta(current.count, previous.count);
  if (typeof current.average === 'number' && typeof previous.average === 'number') return formatDelta(current.average, previous.average);
  if (typeof current.percent === 'number' && typeof previous.percent === 'number') return formatDelta(current.percent, previous.percent);
  return null;
}
