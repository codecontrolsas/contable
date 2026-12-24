'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useReducer } from 'react';
import { toast } from 'sonner';

import type { CrmLossReason, CrmOpportunityStage } from '@/generated/prisma/enums';
import { SEQUENCES_QUERY_KEY } from '@/modules/commercial/features/sequences/query-keys';
import { changeOpportunityStage } from '../../actions.server';
import type { OpportunityCard } from '../../types';
import { OPPORTUNITY_BOARD_QUERY_KEY, OPPORTUNITY_DETAIL_QUERY_KEY } from '../query-keys';
import { decideMove, initialStageChangeState, stageChangeReducer } from '../stage-change-reducer';

type Loss = { lossReason: CrmLossReason; lossNote?: string };

/**
 * Cambios de etapa del tablero: actualización optimista, motivo de pérdida y oferta de conversión.
 * @param canConvert si el usuario puede convertir el lead que acaba de ganarse (se ofrece solo entonces).
 */
export function useStageChange(canConvert: boolean) {
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(stageChangeReducer, initialStageChangeState);

  useEffect(() => {
    if (!state.error) return;
    toast.error(state.error);
    dispatch({ type: 'error-shown' });
  }, [state.error]);

  const run = useCallback(
    async (
      card: Pick<OpportunityCard, 'id' | 'target'>,
      from: CrmOpportunityStage,
      to: CrmOpportunityStage,
      loss?: Loss
    ) => {
      const refetch = () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: OPPORTUNITY_BOARD_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: OPPORTUNITY_DETAIL_QUERY_KEY }),
          // Ganar o perder detiene las secuencias de la oportunidad
          queryClient.invalidateQueries({ queryKey: SEQUENCES_QUERY_KEY }),
        ]);
      try {
        const result = await changeOpportunityStage(card.id, { stage: to, fromStage: from, ...loss });
        if (!result.ok) {
          dispatch({ type: 'failed', id: card.id, message: result.error });
          await refetch();
          return;
        }
        await refetch();
        dispatch({
          type: 'settled',
          id: card.id,
          offerConversion: result.data.offerConversion && canConvert,
          leadId: card.target.kind === 'lead' ? card.target.id : null,
          name: card.target.name,
        });
      } catch {
        dispatch({ type: 'failed', id: card.id, message: 'No se pudo cambiar la etapa' });
        await refetch();
      }
    },
    [queryClient, canConvert]
  );

  const requestMove = useCallback(
    (card: OpportunityCard, to: CrmOpportunityStage) => {
      if (state.overrides[card.id]) return;
      const decision = decideMove(card.stage, to);
      if (decision === 'noop') return;
      if (decision === 'ask-reason') {
        dispatch({ type: 'ask-loss', id: card.id, from: card.stage });
        return;
      }
      dispatch({ type: 'move', id: card.id, to });
      void run(card, card.stage, to);
    },
    [state.overrides, run]
  );

  const confirmLoss = useCallback(
    (lossReason: CrmLossReason, lossNote: string) => {
      const pending = state.pendingLoss;
      if (!pending) return;
      dispatch({ type: 'confirm-loss' });
      const card = { id: pending.id, target: { kind: 'client' as const, id: '', name: '' } };
      void run(card, pending.from, 'LOST', { lossReason, lossNote: lossNote.trim() || undefined });
    },
    [state.pendingLoss, run]
  );

  return {
    overrides: state.overrides,
    pendingLoss: state.pendingLoss,
    conversion: state.conversion,
    requestMove,
    confirmLoss,
    cancelLoss: () => dispatch({ type: 'cancel-loss' }),
    closeConversion: () => dispatch({ type: 'close-conversion' }),
  };
}
