'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

/** Ejecuta una acción de seguimiento: avisa con un toast y refresca la pantalla. Devuelve si salió bien. */
export function useFollowupAction() {
  const router = useRouter();
  return async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
    try {
      await action();
      toast.success(success);
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo completar la acción');
      return false;
    }
  };
}
