import { describe, expect, it } from 'vitest';
import { todayKey } from './dates';
import {
  DEFAULT_INDICATOR_IDS,
  INDICATORS,
  INDICATOR_IDS,
  average,
  countSalesActions,
  daysBetweenKeys,
  inPeriod,
  previousPeriod,
  rate,
  resolvePeriod,
  sumByCurrency,
  trendMonths,
} from './report-rules';

const TODAY = '2026-12-24';

describe('resolvePeriod', () => {
  it('este mes', () => {
    expect(resolvePeriod('this_month', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('mes anterior cruzando el año', () => {
    expect(resolvePeriod('last_month', '2027-01-10')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('trimestre y año', () => {
    expect(resolvePeriod('this_quarter', TODAY)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(resolvePeriod('this_year', TODAY)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
  it('rango tal cual (y lo ordena si viene invertido)', () => {
    expect(resolvePeriod('range', TODAY, { from: '2026-12-10', to: '2026-12-19' })).toEqual({
      from: '2026-12-10',
      to: '2026-12-19',
    });
    expect(resolvePeriod('range', TODAY, { from: '2026-12-19', to: '2026-12-10' })).toEqual({
      from: '2026-12-10',
      to: '2026-12-19',
    });
  });
});

describe('previousPeriod', () => {
  it('mes anterior (febrero de 28 días)', () => {
    expect(previousPeriod('this_month', resolvePeriod('this_month', TODAY))).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(previousPeriod('this_month', { from: '2027-03-01', to: '2027-03-31' })).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
  });
  it('trimestre y año anterior', () => {
    expect(previousPeriod('this_quarter', resolvePeriod('this_quarter', TODAY))).toEqual({
      from: '2026-07-01',
      to: '2026-09-30',
    });
    expect(previousPeriod('this_quarter', { from: '2027-01-01', to: '2027-03-31' })).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(previousPeriod('this_year', resolvePeriod('this_year', TODAY))).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    });
  });
  it('rango de 10 días: los 10 anteriores', () => {
    expect(previousPeriod('range', { from: '2026-12-10', to: '2026-12-19' })).toEqual({
      from: '2026-11-30',
      to: '2026-12-09',
    });
  });
});

describe('inPeriod', () => {
  const december = { from: '2026-12-01', to: '2026-12-31' };
  it('incluye ambos extremos', () => {
    expect(inPeriod('2026-12-01', december)).toBe(true);
    expect(inPeriod('2026-12-31', december)).toBe(true);
    expect(inPeriod('2026-11-30', december)).toBe(false);
    expect(inPeriod('2027-01-01', december)).toBe(false);
  });
  it('22:30 del 31/12 en Argentina (01:30Z del 1/1) cae en diciembre', () => {
    expect(inPeriod(todayKey(new Date('2027-01-01T01:30:00Z')), december)).toBe(true);
  });
});

describe('trendMonths', () => {
  it('los 6 meses que terminan en el mes de period.to', () => {
    const months = trendMonths({ from: '2026-12-01', to: '2026-12-31' });
    expect(months).toHaveLength(6);
    expect(months[0]).toEqual({ from: '2026-07-01', to: '2026-07-31' });
    expect(months[5]).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('cruza el año y usa el mes de period.to', () => {
    const months = trendMonths({ from: '2026-12-15', to: '2027-02-10' });
    expect(months[0]).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(months[5]).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });
});

describe('daysBetweenKeys', () => {
  it('cuenta días de calendario', () => {
    expect(daysBetweenKeys('2026-12-01', '2026-12-24')).toBe(23);
    expect(daysBetweenKeys('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetweenKeys('2026-12-05', '2026-12-05')).toBe(0);
  });
});

describe('sumByCurrency', () => {
  it('separa por moneda, ignora null y pone ARS primero', () => {
    expect(
      sumByCurrency([
        { amount: 1500, currency: 'USD' },
        { amount: 100, currency: 'ARS' },
        { amount: 50, currency: 'ARS' },
        { amount: null, currency: 'USD' },
      ])
    ).toEqual([
      { currency: 'ARS', amount: 150 },
      { currency: 'USD', amount: 1500 },
    ]);
  });
  it('una moneda desconocida va después de ARS y USD', () => {
    const rows = [
      { amount: 7, currency: 'EUR' },
      { amount: 5, currency: 'USD' },
      { amount: 3, currency: 'ARS' },
    ] as unknown as Parameters<typeof sumByCurrency>[0];
    expect(sumByCurrency(rows).map((r) => r.currency)).toEqual(['ARS', 'USD', 'EUR']);
  });
  it('sin filas devuelve vacío; solo una moneda, solo esa', () => {
    expect(sumByCurrency([])).toEqual([]);
    expect(sumByCurrency([{ amount: 5, currency: 'USD' }])).toEqual([{ currency: 'USD', amount: 5 }]);
  });
});

describe('average / rate', () => {
  it('average', () => {
    expect(average([])).toBeNull();
    expect(average([8, 9, 10])).toBe(9);
    expect(average([1, 2, 2])).toBe(1.7);
  });
  it('rate: porcentaje con 1 decimal, null sin base', () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(0, 4)).toBe(0);
    expect(rate(3, 5)).toBe(60);
    expect(rate(1, 3)).toBe(33.3);
  });
});

describe('countSalesActions', () => {
  const until = new Date('2026-12-10T12:00:00Z');
  it('cuenta acciones manuales, mails y presupuestos hasta until; no NOTE ni SYSTEM', () => {
    expect(
      countSalesActions({
        activities: [
          { type: 'CALL', occurredAt: new Date('2026-12-01T12:00:00Z') },
          { type: 'MEETING', occurredAt: new Date('2026-12-10T12:00:00Z') },
          { type: 'NOTE', occurredAt: new Date('2026-12-02T12:00:00Z') },
          { type: 'SYSTEM', occurredAt: new Date('2026-12-02T12:00:00Z') },
          { type: 'VISIT', occurredAt: new Date('2026-12-11T12:00:00Z') },
        ],
        emailsSentAt: [new Date('2026-12-03T12:00:00Z'), new Date('2026-12-12T12:00:00Z')],
        quoteSentAt: [new Date('2026-12-04T12:00:00Z'), new Date('2026-12-20T12:00:00Z')],
        until,
      })
    ).toBe(4);
  });
  it('sin nada es 0', () => {
    expect(countSalesActions({ activities: [], emailsSentAt: [], quoteSentAt: [], until })).toBe(0);
  });
});

describe('INDICATORS', () => {
  it('cada id tiene entrada y las de "sin seguimiento" son fotos', () => {
    expect(INDICATOR_IDS).toHaveLength(27);
    for (const id of INDICATOR_IDS) expect(INDICATORS[id].label.length).toBeGreaterThan(0);
    for (const id of INDICATOR_IDS) {
      expect(INDICATORS[id].kind).toBe(INDICATORS[id].block === 'unattended' ? 'snapshot' : 'period');
    }
  });
  it('hay 15 por defecto', () => {
    expect(DEFAULT_INDICATOR_IDS).toHaveLength(15);
    expect(DEFAULT_INDICATOR_IDS).toContain('actions_per_won');
    expect(DEFAULT_INDICATOR_IDS).not.toContain('close_rate');
  });
});
