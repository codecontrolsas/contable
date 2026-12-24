import type { OpportunityBoard, OpportunityCard } from '../types';

export type BoardFilter = 'all' | 'today' | 'stalled';

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const isOpen = (card: OpportunityCard) => card.stage !== 'WON' && card.stage !== 'LOST';

/** Filtro rápido + búsqueda por empresa u oportunidad (sin distinguir mayúsculas ni tildes). */
export function cardMatches(card: OpportunityCard, filter: BoardFilter, search: string): boolean {
  if (filter === 'today' && !(isOpen(card) && (card.isToday || card.isOverdue))) return false;
  if (filter === 'stalled' && !card.stalled) return false;
  const query = normalize(search);
  if (!query) return true;
  return normalize(card.target.name).includes(query) || normalize(card.name).includes(query);
}

export function filterBoard(board: OpportunityBoard, filter: BoardFilter, search: string): OpportunityBoard {
  if (filter === 'all' && !search.trim()) return board;
  const keep = (cards: OpportunityCard[]) => cards.filter((c) => cardMatches(c, filter, search));
  return {
    open: {
      CONTACT: keep(board.open.CONTACT),
      QUOTE_SENT: keep(board.open.QUOTE_SENT),
      NEGOTIATION: keep(board.open.NEGOTIATION),
    },
    won: keep(board.won),
    lost: keep(board.lost),
  };
}
