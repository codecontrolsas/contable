import { describe, expect, it } from 'vitest';
import { DEFAULT_INDICATOR_IDS } from '@/shared/lib/followup/report-rules';
import { parseReportPreferences } from './report-preferences';

describe('parseReportPreferences', () => {
  it('sin nada guardado devuelve los 15 por defecto', () => {
    const prefs = parseReportPreferences(null);
    expect(prefs.indicators).toHaveLength(15);
    expect(prefs.indicators).toEqual(DEFAULT_INDICATOR_IDS);
  });

  it('descarta ids desconocidos y repetidos', () => {
    const raw = JSON.stringify({ indicators: ['calls', 'inventado', 'won', 'calls'] });
    expect(parseReportPreferences(raw).indicators).toEqual(['calls', 'won']);
  });

  it('JSON roto o de otra forma devuelve los defaults', () => {
    expect(parseReportPreferences('{no es json').indicators).toEqual(DEFAULT_INDICATOR_IDS);
    expect(parseReportPreferences('{"indicators":"calls"}').indicators).toEqual(DEFAULT_INDICATOR_IDS);
    expect(parseReportPreferences('null').indicators).toEqual(DEFAULT_INDICATOR_IDS);
  });

  it('una lista vacía o sin ids conocidos devuelve los defaults', () => {
    expect(parseReportPreferences('{"indicators":[]}').indicators).toEqual(DEFAULT_INDICATOR_IDS);
    expect(parseReportPreferences('{"indicators":["x"]}').indicators).toEqual(DEFAULT_INDICATOR_IDS);
  });

  it('devuelve una copia: mutarla no cambia los defaults', () => {
    parseReportPreferences(null).indicators.pop();
    expect(parseReportPreferences(null).indicators).toHaveLength(15);
  });
});
