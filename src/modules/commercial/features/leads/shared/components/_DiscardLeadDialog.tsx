'use client';

import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';

import { _LossReasonDialog } from '@/modules/commercial/features/opportunities/board/components/_LossReasonDialog';
import { unwrapActionResult } from '@/shared/utils/action-result';
import { discardLead } from '../discard-actions.server';
import type { DiscardLeadInput } from '../discard-schema';

interface Props {
  lead: { id: string; name: string };
  onClose: () => void;
  onSuccess: () => void;
}

/** Pide el motivo (obligatorio) y descarta el lead. Si falla, queda abierto con lo cargado. */
export function _DiscardLeadDialog({ lead, onClose, onSuccess }: Props) {
  const discard = useMutation({
    mutationFn: async (input: DiscardLeadInput) => unwrapActionResult(await discardLead(lead.id, input)),
    onSuccess: () => {
      toast.success('Lead descartado');
      onClose();
      onSuccess();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <_LossReasonDialog
      title={`¿Por qué descartás a ${lead.name}?`}
      description="Sale del seguimiento y se detienen sus secuencias. El motivo queda en el historial y podés recuperarlo cuando quieras."
      confirmLabel="Descartar lead"
      pending={discard.isPending}
      onCancel={onClose}
      onConfirm={(reason, note) => discard.mutate({ reason, note: note.trim() || undefined })}
    />
  );
}
