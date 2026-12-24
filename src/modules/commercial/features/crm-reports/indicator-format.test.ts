import { describe, expect, it } from 'vitest';
import { deltaLabel, deltaTone, formatAverage, formatBreakdown, formatDelta, formatPercentValue } from './indicator-format';

describe('indicator-format', () => {
  it('variación con signo, menos tipográfico e igual', () => {
    expect(formatDelta(15, 12)).toBe('+3');
    expect(formatDelta(3, 5)).toBe('−2');
    expect(formatDelta(4, 4)).toBe('=');
    expect(formatDelta(2.5, 1)).toBe('+1,5');
  });

  it('promedios con un decimal y — sin base', () => {
    expect(formatAverage(9)).toBe('9,0');
    expect(formatAverage(null)).toBe('—');
    expect(formatPercentValue(43.127)).toBe('43,1%');
    expect(formatPercentValue(null)).toBe('—');
  });

  it('desglose: top 3 y — cuando está vacío', () => {
    expect(formatBreakdown(undefined)).toEqual(['—']);
    expect(formatBreakdown([])).toEqual(['—']);
    const rows = [1, 2, 3, 4].map((n) => ({ label: `M${n}`, count: n }));
    expect(formatBreakdown(rows)).toEqual(['M1 · 1', 'M2 · 2', 'M3 · 3']);
  });

  it('polaridad: en perdidas y eficiencia bajar es bueno', () => {
    expect(deltaTone('won', '+2')).toBe('good');
    expect(deltaTone('won', '−2')).toBe('bad');
    expect(deltaTone('lost', '+1')).toBe('bad');
    expect(deltaTone('lost', '−1')).toBe('good');
    expect(deltaTone('days_to_win', '−3')).toBe('good');
    expect(deltaTone('actions_per_won', '+1,5')).toBe('bad');
    expect(deltaTone('calls', '=')).toBe('neutral');
  });

  it('no compara las fotos de hoy ni el dinero', () => {
    expect(deltaLabel({ count: 3 }, null)).toBeNull();
    expect(deltaLabel({ money: [] }, { money: [] })).toBeNull();
    expect(deltaLabel({ count: 3 }, { count: 1 })).toBe('+2');
  });
});
