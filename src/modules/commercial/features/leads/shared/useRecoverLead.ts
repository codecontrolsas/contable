'use client';

import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';

import { unwrapActionResult } from '@/shared/utils/action-result';
import { recoverLead } from './discard-actions.server';

/** Recupera un lead descartado; lo usan la lista y la ficha. */
export function useRecoverLead(onSuccess: () => void) {
  return useMutation({
    mutationFn: async (leadId: string) => unwrapActionResult(await recoverLead(leadId)),
    onSuccess: () => {
      toast.success('Lead recuperado');
      onSuccess();
    },
    onError: (error) => toast.error(error.message),
  });
}
