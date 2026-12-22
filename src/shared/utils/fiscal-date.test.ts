import moment from 'moment';
import { describe, expect, it } from 'vitest';

import { toFiscalDate } from './fiscal-date';

describe('toFiscalDate', () => {
  it('lleva cualquier hora del día al mediodía local del mismo día', () => {
    for (const hour of [0, 1, 11, 12, 21, 23]) {
      const date = toFiscalDate(new Date(2026, 11, 22, hour, 59, 30, 500));
      expect(moment(date).format('YYYY-MM-DD HH:mm:ss.SSS')).toBe('2026-12-22 12:00:00.000');
    }
  });

  it('acepta texto ISO y no modifica la fecha recibida', () => {
    const original = new Date(2026, 11, 22, 23, 30);
    toFiscalDate(original);
    expect(original.getHours()).toBe(23);
    expect(moment(toFiscalDate('2026-12-01T15:00:00')).format('YYYY-MM-DD HH:mm')).toBe('2026-12-01 12:00');
  });

  it('sin fecha usa hoy', () => {
    expect(moment(toFiscalDate()).format('YYYY-MM-DD HH:mm')).toBe(moment().format('YYYY-MM-DD') + ' 12:00');
  });
});
