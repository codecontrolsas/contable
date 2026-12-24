import { describe, expect, it } from 'vitest';
import { commitmentSequenceTag } from './sequence-tag';

describe('commitmentSequenceTag', () => {
  it('arma "<secuencia> <n>/<total>"', () => {
    expect(
      commitmentSequenceTag({ sequenceStep: 2, sequenceRun: { sequence: { name: 'Presupuesto enviado', _count: { steps: 3 } } } })
    ).toBe('Presupuesto enviado 2/3');
  });

  it('null si el compromiso no viene de una secuencia', () => {
    expect(commitmentSequenceTag({})).toBeNull();
    expect(commitmentSequenceTag({ sequenceStep: null, sequenceRun: null })).toBeNull();
    expect(commitmentSequenceTag({ sequenceStep: 1, sequenceRun: null })).toBeNull();
  });
});
