'use client';

import { useCallback, useSyncExternalStore } from 'react';
import type { IndicatorId } from '@/shared/lib/followup/report-rules';
import {
  defaultReportPreferences,
  parseReportPreferences,
  reportPrefsKey,
  type ReportPreferences,
} from './report-preferences';

const CHANGE_EVENT = 'crm-report-prefs-change';
const SERVER_PREFERENCES = defaultReportPreferences();

// Referencia estable para useSyncExternalStore: solo se reparsea si cambió el texto guardado.
let cachedRaw: string | null | undefined;
let cachedResult: ReportPreferences = SERVER_PREFERENCES;

function getSnapshot(companyId: string): ReportPreferences {
  if (typeof window === 'undefined') return SERVER_PREFERENCES;
  const raw = localStorage.getItem(reportPrefsKey(companyId));
  if (raw === cachedRaw) return cachedResult;
  cachedRaw = raw;
  cachedResult = parseReportPreferences(raw);
  return cachedResult;
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function save(companyId: string, prefs: ReportPreferences): void {
  localStorage.setItem(reportPrefsKey(companyId), JSON.stringify(prefs));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Indicadores elegidos, por empresa, guardados en el navegador. */
export function useReportPreferences(companyId: string) {
  const preferences = useSyncExternalStore(
    subscribe,
    () => getSnapshot(companyId),
    () => SERVER_PREFERENCES
  );

  const setIndicators = useCallback(
    (indicators: IndicatorId[]) => save(companyId, { indicators }),
    [companyId]
  );

  const resetDefaults = useCallback(() => save(companyId, defaultReportPreferences()), [companyId]);

  return { preferences, setIndicators, resetDefaults };
}
