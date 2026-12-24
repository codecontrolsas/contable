import { describe, expect, it } from 'vitest';

import type { OpportunityBoard, OpportunityCard } from '../types';
import { cardMatches, filterBoard } from './board-filters';

const base: OpportunityCard = {
  id: '1',
  name: 'Mantenimiento flota 2027',
  stage: 'CONTACT',
  target: { kind: 'client', id: 'c1', name: 'Transportes Ñandú SA' },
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
};
const make = (patch: Partial<OpportunityCard>): OpportunityCard => ({ ...base, ...patch });

describe('cardMatches', () => {
  it('"all" sin búsqueda deja pasar todo', () => {
    expect(cardMatches(base, 'all', '')).toBe(true);
  });

  it('"today": abiertas con próximo paso hoy o vencido', () => {
    expect(cardMatches(make({ isToday: true }), 'today', '')).toBe(true);
    expect(cardMatches(make({ isOverdue: true }), 'today', '')).toBe(true);
    expect(cardMatches(base, 'today', '')).toBe(false);
    expect(cardMatches(make({ stage: 'WON', isToday: true }), 'today', '')).toBe(false);
  });

  it('"stalled": solo las trabadas', () => {
    const stalled = make({ stalled: { kind: 'no_next_step', label: 'Sin próximo paso' } });
    expect(cardMatches(stalled, 'stalled', '')).toBe(true);
    expect(cardMatches(base, 'stalled', '')).toBe(false);
  });

  it('busca por empresa u oportunidad, sin distinguir mayúsculas ni tildes', () => {
    expect(cardMatches(base, 'all', 'nandu')).toBe(true);
    expect(cardMatches(base, 'all', 'FLOTA')).toBe(true);
    expect(cardMatches(base, 'all', 'otra cosa')).toBe(false);
  });

  it('combina filtro y búsqueda', () => {
    expect(cardMatches(make({ isToday: true }), 'today', 'flota')).toBe(true);
    expect(cardMatches(make({ isToday: true }), 'today', 'zzz')).toBe(false);
  });
});

describe('filterBoard', () => {
  it('filtra cada columna', () => {
    const board: OpportunityBoard = {
      open: { CONTACT: [base, make({ id: '2', isToday: true })], QUOTE_SENT: [], NEGOTIATION: [] },
      won: [make({ id: '3', stage: 'WON' })],
      lost: [],
    };
    const result = filterBoard(board, 'today', '');
    expect(result.open.CONTACT.map((c) => c.id)).toEqual(['2']);
    expect(result.won).toEqual([]);
  });

  it('sin filtro ni búsqueda devuelve el mismo tablero', () => {
    const board: OpportunityBoard = { open: { CONTACT: [], QUOTE_SENT: [], NEGOTIATION: [] }, won: [], lost: [] };
    expect(filterBoard(board, 'all', '  ')).toBe(board);
  });
});
