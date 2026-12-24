import { describe, expect, it } from 'vitest';
import { needsNextStep, pickNextStep } from './next-step';

const d = (s: string) => new Date(s + 'T00:00:00.000Z');

describe('pickNextStep', () => {
  it('elige el compromiso nuestro pendiente más temprano e ignora el resto', () => {
    const items = [
      { id: 'a', party: 'THEM', status: 'PENDING', dueDate: d('2026-12-01') },
      { id: 'b', party: 'US', status: 'DONE', dueDate: d('2026-12-02') },
      { id: 'c', party: 'US', status: 'CANCELLED', dueDate: d('2026-12-03') },
      { id: 'd', party: 'US', status: 'PENDING', dueDate: d('2026-12-20') },
      { id: 'e', party: 'US', status: 'PENDING', dueDate: d('2026-12-10') },
    ] as const;
    expect(pickNextStep([...items])?.id).toBe('e');
  });
  it('devuelve null si no hay candidatos', () => {
    expect(pickNextStep([])).toBeNull();
    expect(pickNextStep([{ party: 'THEM', status: 'PENDING', dueDate: d('2026-12-01') }])).toBeNull();
  });
});

describe('needsNextStep', () => {
  it('es true para un estado activo sin próximo paso', () => {
    expect(needsNextStep('NEGOTIATING', null)).toBe(true);
  });
  it('es false para estados cerrados', () => {
    expect(needsNextStep('REJECTED', null)).toBe(false);
  });
  it('es false si ya hay próximo paso', () => {
    expect(needsNextStep('NEW', { id: 'x' })).toBe(false);
  });
});
