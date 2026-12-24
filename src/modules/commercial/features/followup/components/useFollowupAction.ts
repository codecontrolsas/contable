'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { OPPORTUNITY_BOARD_QUERY_KEY, OPPORTUNITY_DETAIL_QUERY_KEY } from '@/modules/commercial/features/opportunities/board/query-keys';
import { SEQUENCES_QUERY_KEY } from '@/modules/commercial/features/sequences/query-keys';
import type { ActionResult } from '@/shared/utils/action-result';

/**
 * Ejecuta una acción de seguimiento: avisa con un toast y refresca la pantalla (y el tablero y el panel
 * de oportunidades, que muestran el mismo seguimiento). Devuelve si salió bien.
 */
export function useFollowupAction() {
  const router = useRouter();
  const queryClient = useQueryClient();
  type Run = {
    (action: () => Promise<ActionResult<unknown>>, success: string): Promise<boolean>;
    <T>(action: () => Promise<ActionResult<T>>, success: (data: T) => string): Promise<boolean>;
  };
  const run: Run = async <T,>(action: () => Promise<ActionResult<T>>, success: string | ((data: T) => string)): Promise<boolean> => {
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(typeof success === 'function' ? success(result.data) : success);
      // Primero se refrescan las consultas (el panel de oportunidades) y recién después la pantalla,
      // para que el router.refresh() no compita con los refetch
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_BOARD_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_DETAIL_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: SEQUENCES_QUERY_KEY }),
      ]);
      router.refresh();
      return true;
    } catch {
      toast.error('No se pudo completar la acción');
      return false;
    }
  };
  return run;
}
