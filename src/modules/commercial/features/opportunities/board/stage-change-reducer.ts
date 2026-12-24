import type { CrmOpportunityStage } from '@/generated/prisma/enums';
import type { OpenOpportunityStage, OpportunityBoard, OpportunityCard } from '../types';

/** Qué hacer al soltar una tarjeta: nada, pedir el motivo de pérdida o aplicar el cambio. */
export type MoveDecision = 'noop' | 'ask-reason' | 'apply';

export function decideMove(from: CrmOpportunityStage, to: CrmOpportunityStage): MoveDecision {
  if (from === to) return 'noop';
  if (to === 'LOST') return 'ask-reason';
  return 'apply';
}

export type StageChangeState = {
  /** Etapa optimista de las tarjetas cuyo cambio todavía espera al servidor. */
  overrides: Record<string, CrmOpportunityStage>;
  /** Tarjeta soltada en Perdido a la espera del motivo. */
  pendingLoss: { id: string; from: CrmOpportunityStage } | null;
  /** Lead ganado que se ofrece convertir en cliente. */
  conversion: { leadId: string; name: string } | null;
  error: string | null;
};

export const initialStageChangeState: StageChangeState = {
  overrides: {},
  pendingLoss: null,
  conversion: null,
  error: null,
};

export type StageChangeAction =
  | { type: 'move'; id: string; to: CrmOpportunityStage }
  | { type: 'ask-loss'; id: string; from: CrmOpportunityStage }
  | { type: 'cancel-loss' }
  | { type: 'confirm-loss' }
  | { type: 'failed'; id: string; message: string }
  | { type: 'settled'; id: string; offerConversion: boolean; leadId: string | null; name: string }
  | { type: 'close-conversion' }
  | { type: 'error-shown' };

const without = (overrides: StageChangeState['overrides'], id: string) => {
  return Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== id));
};

export function stageChangeReducer(state: StageChangeState, action: StageChangeAction): StageChangeState {
  switch (action.type) {
    case 'move':
      return { ...state, overrides: { ...state.overrides, [action.id]: action.to } };
    case 'ask-loss':
      return { ...state, pendingLoss: { id: action.id, from: action.from } };
    case 'cancel-loss':
      return { ...state, pendingLoss: null };
    case 'confirm-loss':
      if (!state.pendingLoss) return state;
      return { ...state, pendingLoss: null, overrides: { ...state.overrides, [state.pendingLoss.id]: 'LOST' } };
    case 'failed':
      return { ...state, overrides: without(state.overrides, action.id), error: action.message };
    case 'settled':
      return {
        ...state,
        overrides: without(state.overrides, action.id),
        conversion: action.offerConversion && action.leadId ? { leadId: action.leadId, name: action.name } : null,
      };
    case 'close-conversion':
      return { ...state, conversion: null };
    case 'error-shown':
      return { ...state, error: null };
  }
}

const OPEN_STAGES: OpenOpportunityStage[] = ['CONTACT', 'QUOTE_SENT', 'NEGOTIATION'];

/** El tablero tal como se ve mientras hay cambios de etapa sin confirmar por el servidor. */
export function applyOverrides(board: OpportunityBoard, overrides: StageChangeState['overrides']): OpportunityBoard {
  if (Object.keys(overrides).length === 0) return board;

  const columns: Record<CrmOpportunityStage, OpportunityCard[]> = {
    CONTACT: [],
    QUOTE_SENT: [],
    NEGOTIATION: [],
    WON: [],
    LOST: [],
  };
  const all = [...OPEN_STAGES.flatMap((s) => board.open[s]), ...board.won, ...board.lost];
  for (const card of all) {
    const stage = overrides[card.id] ?? card.stage;
    columns[stage].push(stage === card.stage ? card : { ...card, stage });
  }
  return {
    open: { CONTACT: columns.CONTACT, QUOTE_SENT: columns.QUOTE_SENT, NEGOTIATION: columns.NEGOTIATION },
    won: columns.WON,
    lost: columns.LOST,
  };
}
