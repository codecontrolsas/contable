import { describe, expect, it } from 'vitest';
import { DEFAULT_SEQUENCES } from './sequence-defaults';

describe('DEFAULT_SEQUENCES', () => {
  it('trae las tres secuencias de entrada', () => {
    expect(DEFAULT_SEQUENCES.map((s) => s.name)).toEqual(['Presupuesto enviado', 'Lead nuevo', 'Renovación de abono']);
  });

  it('a lo sumo una con autoStart por disparador', () => {
    const autoStarted = DEFAULT_SEQUENCES.filter((s) => s.autoStart).map((s) => s.trigger);
    expect(new Set(autoStarted).size).toBe(autoStarted.length);
  });

  it('la renovación avisa 30, 15 y 5 días antes', () => {
    const renewal = DEFAULT_SEQUENCES.find((s) => s.trigger === 'RENEWAL');
    expect(renewal?.steps.map((s) => s.offsetDays)).toEqual([30, 15, 5]);
  });
});
