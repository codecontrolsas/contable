import { describe, expect, it } from 'vitest';
import { addDaysKey, classifyDue, dateFromKey, dateKey, todayKey } from './dates';

describe('todayKey', () => {
  it('usa el día de Argentina (22:00 locales sigue siendo el 23)', () => {
    expect(todayKey(new Date('2026-12-24T01:00:00Z'))).toBe('2026-12-23');
  });
  it('cambia de día a las 00:00 de Argentina', () => {
    expect(todayKey(new Date('2026-12-24T03:00:00Z'))).toBe('2026-12-24');
  });
});

describe('dateKey / dateFromKey', () => {
  it('hacen ida y vuelta', () => {
    expect(dateKey(dateFromKey('2026-12-23'))).toBe('2026-12-23');
  });
});

describe('addDaysKey', () => {
  it('suma días cruzando el mes y el año', () => {
    expect(addDaysKey('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysKey('2026-12-23', -1)).toBe('2026-12-22');
  });
});

describe('classifyDue', () => {
  const today = '2026-12-23';
  it('clasifica cada franja', () => {
    expect(classifyDue('2026-12-22', today)).toBe('overdue');
    expect(classifyDue('2026-12-23', today)).toBe('today');
    expect(classifyDue('2026-12-24', today)).toBe('upcoming');
    expect(classifyDue('2026-12-30', today)).toBe('upcoming');
    expect(classifyDue('2026-12-31', today)).toBe('later');
  });
});
