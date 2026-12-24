import { DEFAULT_INDICATOR_IDS, INDICATOR_IDS, type IndicatorId } from '@/shared/lib/followup/report-rules';

// Módulo puro: lo importan client components y los tests.

export type ReportPreferences = { indicators: IndicatorId[] };

export const REPORT_PREFS_KEY_PREFIX = 'crm-report-prefs-';

export const reportPrefsKey = (companyId: string) => `${REPORT_PREFS_KEY_PREFIX}${companyId}`;

export function defaultReportPreferences(): ReportPreferences {
  return { indicators: [...DEFAULT_INDICATOR_IDS] };
}

/** Lee lo guardado en el navegador: inválido, vacío o sin ids conocidos → los indicadores por defecto. */
export function parseReportPreferences(raw: string | null): ReportPreferences {
  if (!raw) return defaultReportPreferences();
  try {
    const parsed: unknown = JSON.parse(raw);
    const list = (parsed as { indicators?: unknown } | null)?.indicators;
    if (!Array.isArray(list)) return defaultReportPreferences();
    const known = new Set<string>(INDICATOR_IDS);
    const indicators = [...new Set(list.filter((id): id is IndicatorId => typeof id === 'string' && known.has(id)))];
    return indicators.length > 0 ? { indicators } : defaultReportPreferences();
  } catch {
    return defaultReportPreferences();
  }
}
