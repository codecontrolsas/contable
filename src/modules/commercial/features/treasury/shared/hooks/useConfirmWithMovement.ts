'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { getConfirmationMovementOptions } from '../bank-movement-usage/actions.server';
import type { MovementChoices, MovementDocumentKind, PaymentMovementOptions } from '../bank-movement-usage/types';

interface Args {
  kind: MovementDocumentKind;
  /** Confirma el documento; lanza si falla */
  confirm: (documentId: string, choices: MovementChoices) => Promise<unknown>;
  successMessage: string;
  errorMessage: string;
  onDone: () => void;
}

/**
 * Confirmar un documento ofreciendo antes los movimientos del banco que coinciden.
 * Sin candidatos confirma directo; con candidatos abre el diálogo de elección.
 */
export function useConfirmWithMovement({ kind, confirm, successMessage, errorMessage, onDone }: Args) {
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [options, setOptions] = useState<PaymentMovementOptions[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async (id: string, choices: MovementChoices) => {
    setBusy(true);
    try {
      await confirm(id, choices);
      toast.success(successMessage);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : errorMessage);
    } finally {
      setBusy(false);
      setOptions([]);
      setDocumentId(null);
    }
  };

  /** Busca candidatos y confirma (con o sin diálogo) */
  const start = async (id: string) => {
    setBusy(true);
    const result = await getConfirmationMovementOptions(kind, id);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (result.data.length === 0) {
      await run(id, {});
      return;
    }
    setDocumentId(id);
    setOptions(result.data);
  };

  const cancel = () => {
    setOptions([]);
    setDocumentId(null);
  };

  return {
    start,
    busy,
    dialogProps: {
      open: options.length > 0,
      options,
      busy,
      onConfirm: (choices: MovementChoices) => documentId && run(documentId, choices),
      onCancel: cancel,
    },
  };
}
