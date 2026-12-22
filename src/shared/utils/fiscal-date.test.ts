import { afterEach, describe, expect, it, vi } from 'vitest';

import { formatFiscalDate, parseFiscalDate, toFiscalDate } from './fiscal-date';

// Instantes en UTC explícitos: el resultado no depende de la zona horaria del proceso
// (correr con TZ=UTC, TZ=America/Argentina/Buenos_Aires o TZ=Asia/Tokyo da lo mismo).
const iso = (date: Date) => date.toISOString();

afterEach(() => {
  vi.useRealTimers();
});

describe('toFiscalDate', () => {
  it('devuelve el mediodía argentino (15:00Z) del día argentino de la fecha', () => {
    expect(iso(toFiscalDate(new Date('2026-12-22T03:00:00.000Z')))).toBe('2026-12-22T15:00:00.000Z'); // 00:00 AR
    expect(iso(toFiscalDate(new Date('2026-12-22T15:00:00.000Z')))).toBe('2026-12-22T15:00:00.000Z'); // 12:00 AR
    expect(iso(toFiscalDate(new Date('2026-12-23T02:59:59.999Z')))).toBe('2026-12-22T15:00:00.000Z'); // 23:59 AR
  });

  it('cerca de la medianoche UTC manda el día argentino, no el UTC', () => {
    // 22/12 23:30 en Argentina = 23/12 02:30 UTC
    expect(iso(toFiscalDate(new Date('2026-12-23T02:30:00.000Z')))).toBe('2026-12-22T15:00:00.000Z');
    // 23/12 00:30 UTC = 22/12 21:30 en Argentina
    expect(iso(toFiscalDate(new Date('2026-12-23T00:30:00.000Z')))).toBe('2026-12-22T15:00:00.000Z');
  });

  it('no modifica la fecha recibida y acepta texto ISO con zona', () => {
    const original = new Date('2026-12-23T02:30:00.000Z');
    toFiscalDate(original);
    expect(iso(original)).toBe('2026-12-23T02:30:00.000Z');
    expect(iso(toFiscalDate('2026-12-01T15:00:00-03:00'))).toBe('2026-12-01T15:00:00.000Z');
  });

  it('sin fecha usa el día argentino de hoy', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T01:00:00.000Z')); // 22/12 22:00 en Argentina
    expect(iso(toFiscalDate())).toBe('2026-12-22T15:00:00.000Z');
  });
});

describe('formatFiscalDate', () => {
  it('formatea en el huso de Argentina', () => {
    expect(formatFiscalDate(new Date('2026-12-23T02:30:00.000Z'), 'YYYYMMDD')).toBe('20261222');
    expect(formatFiscalDate(new Date('2026-12-23T03:00:00.000Z'), 'DD/MM/YYYY')).toBe('23/12/2026');
  });
});

describe('parseFiscalDate', () => {
  it('lee una fecha de ARCA como el mediodía argentino de ese día', () => {
    expect(iso(parseFiscalDate('20270101'))).toBe('2027-01-01T15:00:00.000Z');
    expect(formatFiscalDate(parseFiscalDate('20270101'), 'YYYYMMDD')).toBe('20270101');
  });
});
