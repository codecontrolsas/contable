'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import type { ActionResult } from '@/shared/utils/action-result';

/** Ejecuta una acción de seguimiento: avisa con un toast y refresca la pantalla. Devuelve si salió bien. */
export function useFollowupAction() {
  const router = useRouter();
  return async (action: () => Promise<ActionResult<unknown>>, success: string): Promise<boolean> => {
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(success);
      router.refresh();
      return true;
    } catch {
      toast.error('No se pudo completar la acción');
      return false;
    }
  };
}
