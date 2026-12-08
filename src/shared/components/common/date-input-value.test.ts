import { describe, expect, it } from 'vitest';
import moment from 'moment';
import { parseDateInputValue, toDateInputValue } from './_DateInput';

describe('toDateInputValue', () => {
  it('vacío para null, undefined y Date inválida', () => {
    expect(toDateInputValue(null)).toBe('');
    expect(toDateInputValue(undefined)).toBe('');
    expect(toDateInputValue(new Date('nope'))).toBe('');
  });

  it('formatea una Date en hora local', () => {
    expect(toDateInputValue(new Date(2026, 11, 8, 12))).toBe('2026-12-08');
  });

  it('en modo utc usa el día UTC (medianoche UTC no corre al día anterior)', () => {
    expect(toDateInputValue(new Date(Date.UTC(2026, 11, 8)), true)).toBe('2026-12-08');
  });

  it('acepta texto YYYY-MM-DD o ISO completo', () => {
    expect(toDateInputValue('2026-12-08')).toBe('2026-12-08');
    expect(toDateInputValue('2026-12-08T00:00:00.000Z')).toBe('2026-12-08');
    expect(toDateInputValue('basura')).toBe('');
  });
});

describe('parseDateInputValue', () => {
  it('undefined si está vacío o es inválido', () => {
    expect(parseDateInputValue('')).toBeUndefined();
    expect(parseDateInputValue('2026-02-30')).toBeUndefined();
  });

  it('devuelve el día a las 12:00 locales', () => {
    const date = parseDateInputValue('2026-12-08');
    expect(moment(date).format('YYYY-MM-DD HH:mm')).toBe('2026-12-08 12:00');
  });

  it('en modo utc devuelve medianoche UTC', () => {
    expect(parseDateInputValue('2026-12-08', true)?.toISOString()).toBe('2026-12-08T00:00:00.000Z');
  });

  it('ida y vuelta conserva el día', () => {
    for (const raw of ['2026-01-01', '2026-12-31', '2024-02-29']) {
      expect(toDateInputValue(parseDateInputValue(raw))).toBe(raw);
      expect(toDateInputValue(parseDateInputValue(raw, true), true)).toBe(raw);
    }
  });
});
