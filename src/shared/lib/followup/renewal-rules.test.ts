import { describe, expect, it } from 'vitest';
import { isInRenewalWindow, renewalOpportunityName, renewedPeriod } from './renewal-rules';

describe('isInRenewalWindow', () => {
  it('true hasta hoy + 30 días inclusive', () => {
    expect(isInRenewalWindow('2027-01-23', '2026-12-24')).toBe(true);
  });
  it('false un día después', () => {
    expect(isInRenewalWindow('2027-01-24', '2026-12-24')).toBe(false);
  });
  it('true si ya venció', () => {
    expect(isInRenewalWindow('2026-11-01', '2026-12-24')).toBe(true);
  });
});

describe('renewedPeriod', () => {
  it('suma un año al vencimiento', () => {
    expect(renewedPeriod('2027-01-15', '2026-12-24')).toEqual({ startKey: '2027-01-15', endKey: '2028-01-15' });
  });
  it('salta años mientras el fin quede antes de hoy', () => {
    expect(renewedPeriod('2025-10-10', '2026-12-24')).toEqual({ startKey: '2025-10-10', endKey: '2027-10-10' });
  });
  it('29/02 pasa a 28/02 en año no bisiesto', () => {
    expect(renewedPeriod('2028-02-29', '2028-03-01').endKey).toBe('2029-02-28');
  });
});

describe('renewalOpportunityName', () => {
  it('usa el año del vencimiento', () => {
    expect(renewalOpportunityName('Mantenimiento planta', '2027-01-15')).toBe('Renovación — Mantenimiento planta 2027');
  });
});
