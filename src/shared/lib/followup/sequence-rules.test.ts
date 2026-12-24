import { describe, expect, it } from 'vitest';
import { nextStepOf, sequenceTag, stepCommitmentDescription, stepDueKey } from './sequence-rules';

describe('stepDueKey', () => {
  const base = { fromKey: '2026-12-24', renewalEndKey: '2027-01-20', today: '2026-12-24' };
  it('RENEWAL con fecha pasada cae en hoy', () => {
    expect(stepDueKey({ ...base, trigger: 'RENEWAL', offsetDays: 30 })).toBe('2026-12-24');
  });
  it('RENEWAL cuenta hacia atrás desde el vencimiento', () => {
    expect(stepDueKey({ ...base, trigger: 'RENEWAL', offsetDays: 15 })).toBe('2027-01-05');
  });
  it('MANUAL cuenta hacia adelante desde la fecha de arranque', () => {
    expect(stepDueKey({ ...base, renewalEndKey: null, trigger: 'MANUAL', offsetDays: 3 })).toBe('2026-12-27');
  });
});

describe('stepCommitmentDescription', () => {
  it('antepone la etiqueta de la acción', () => {
    expect(stepCommitmentDescription('CALL', 'Llamada de presentación')).toBe('Llamar: Llamada de presentación');
  });
});

describe('sequenceTag', () => {
  it('arma nombre n/total', () => {
    expect(sequenceTag('Presupuesto enviado', 2, 3)).toBe('Presupuesto enviado 2/3');
  });
});

describe('nextStepOf', () => {
  const steps = [{ order: 2 }, { order: 1 }, { order: 3 }];
  it('devuelve el paso de orden inmediatamente mayor', () => {
    expect(nextStepOf(steps, 1)).toEqual({ order: 2 });
  });
  it('devuelve null tras el último', () => {
    expect(nextStepOf(steps, 3)).toBeNull();
  });
});
