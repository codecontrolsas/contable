import { describe, expect, it } from 'vitest';

import type { OpportunityBoard, OpportunityCard } from '../types';
import {
  applyOverrides,
  decideMove,
  initialStageChangeState,
  stageChangeReducer,
  type StageChangeState,
} from './stage-change-reducer';

const card = (id: string, stage: OpportunityCard['stage']): OpportunityCard => ({
  id,
  name: `Oportunidad ${id}`,
  stage,
  target: { kind: 'lead', id: `lead-${id}`, name: `Empresa ${id}` },
  nextStep: null,
  nextStepTag: null,
  isRenewal: false,
  isOverdue: false,
  isToday: false,
  stalled: null,
  acceptedQuote: null,
  amount: null,
  expectedCloseDate: null,
  closedAt: null,
});

const board: OpportunityBoard = {
  open: { CONTACT: [card('a', 'CONTACT'), card('b', 'CONTACT')], QUOTE_SENT: [], NEGOTIATION: [card('c', 'NEGOTIATION')] },
  won: [],
  lost: [],
};

const run = (...actions: Parameters<typeof stageChangeReducer>[1][]): StageChangeState =>
  actions.reduce(stageChangeReducer, initialStageChangeState);

describe('decideMove', () => {
  it('soltar en la misma columna no hace nada', () => {
    expect(decideMove('CONTACT', 'CONTACT')).toBe('noop');
  });
  it('soltar en Perdido pide el motivo antes de llamar al servidor', () => {
    expect(decideMove('CONTACT', 'LOST')).toBe('ask-reason');
  });
  it('cualquier otra etapa se aplica', () => {
    expect(decideMove('CONTACT', 'WON')).toBe('apply');
    expect(decideMove('LOST', 'CONTACT')).toBe('apply');
  });
});

describe('stageChangeReducer', () => {
  it('mover: aplica el cambio de forma optimista', () => {
    const state = run({ type: 'move', id: 'a', to: 'NEGOTIATION' });
    expect(state.overrides).toEqual({ a: 'NEGOTIATION' });
    expect(state.pendingLoss).toBeNull();
  });

  it('error del servidor: restaura la tarjeta y guarda el mensaje', () => {
    const state = run({ type: 'move', id: 'a', to: 'WON' }, { type: 'failed', id: 'a', message: 'La oportunidad cambió de etapa' });
    expect(state.overrides).toEqual({});
    expect(state.error).toBe('La oportunidad cambió de etapa');
    expect(run({ type: 'error-shown' }).error).toBeNull();
  });

  it('soltar en Perdido: queda pendiente el motivo y no se mueve nada', () => {
    const state = run({ type: 'ask-loss', id: 'a', from: 'CONTACT' });
    expect(state.pendingLoss).toEqual({ id: 'a', from: 'CONTACT' });
    expect(state.overrides).toEqual({});
  });

  it('cancelar el motivo: la tarjeta sigue en su lugar y no hay llamada pendiente', () => {
    const state = run({ type: 'ask-loss', id: 'a', from: 'CONTACT' }, { type: 'cancel-loss' });
    expect(state.pendingLoss).toBeNull();
    expect(state.overrides).toEqual({});
  });

  it('confirmar el motivo: mueve a Perdido de forma optimista y cierra el pedido', () => {
    const state = run({ type: 'ask-loss', id: 'a', from: 'CONTACT' }, { type: 'confirm-loss' });
    expect(state.pendingLoss).toBeNull();
    expect(state.overrides).toEqual({ a: 'LOST' });
  });

  it('confirmar sin pedido pendiente no hace nada', () => {
    expect(run({ type: 'confirm-loss' })).toEqual(initialStageChangeState);
  });

  it('error al confirmar la pérdida: vuelve a su lugar', () => {
    const state = run(
      { type: 'ask-loss', id: 'a', from: 'CONTACT' },
      { type: 'confirm-loss' },
      { type: 'failed', id: 'a', message: 'Error' }
    );
    expect(state.overrides).toEqual({});
    expect(state.error).toBe('Error');
  });

  it('ganada con oferta de conversión: abre la conversión del lead', () => {
    const state = run(
      { type: 'move', id: 'a', to: 'WON' },
      { type: 'settled', id: 'a', offerConversion: true, leadId: 'lead-a', name: 'Empresa a' }
    );
    expect(state.overrides).toEqual({});
    expect(state.conversion).toEqual({ leadId: 'lead-a', name: 'Empresa a' });
  });

  it('ganada sin oferta (o sin lead): no abre la conversión', () => {
    const base = { type: 'settled', id: 'a', name: 'x' } as const;
    expect(run({ ...base, offerConversion: false, leadId: 'l' }).conversion).toBeNull();
    expect(run({ ...base, offerConversion: true, leadId: null }).conversion).toBeNull();
  });

  it('cerrar la conversión', () => {
    const state = run(
      { type: 'settled', id: 'a', offerConversion: true, leadId: 'l', name: 'x' },
      { type: 'close-conversion' }
    );
    expect(state.conversion).toBeNull();
  });
});

describe('applyOverrides', () => {
  it('sin cambios devuelve el mismo tablero', () => {
    expect(applyOverrides(board, {})).toBe(board);
  });

  it('mueve la tarjeta a la columna destino con la etapa nueva', () => {
    const result = applyOverrides(board, { a: 'WON', c: 'QUOTE_SENT' });
    expect(result.open.CONTACT.map((c) => c.id)).toEqual(['b']);
    expect(result.open.QUOTE_SENT.map((c) => c.id)).toEqual(['c']);
    expect(result.open.QUOTE_SENT[0].stage).toBe('QUOTE_SENT');
    expect(result.won.map((c) => c.id)).toEqual(['a']);
    expect(result.won[0].stage).toBe('WON');
  });

  it('mover a Perdido', () => {
    expect(applyOverrides(board, { b: 'LOST' }).lost.map((c) => c.id)).toEqual(['b']);
  });

  it('ignora overrides de tarjetas que ya no están', () => {
    expect(applyOverrides(board, { zzz: 'WON' }).won).toEqual([]);
  });
});
