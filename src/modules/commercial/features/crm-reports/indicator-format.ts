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

/** Variación contra el período anterior; null si el indicador no compara (foto de hoy, dinero, desglose). */
export function deltaLabel(current: IndicatorMeasure, previous: IndicatorMeasure | null | undefined): string | null {
  if (!previous) return null;
  if (current.count !== undefined && previous.count !== undefined) return formatDelta(current.count, previous.count);
  if (typeof current.average === 'number' && typeof previous.average === 'number') return formatDelta(current.average, previous.average);
  if (typeof current.percent === 'number' && typeof previous.percent === 'number') return formatDelta(current.percent, previous.percent);
  return null;
}
