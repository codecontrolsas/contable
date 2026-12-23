'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import type { ActionResult } from '@/shared/utils/action-result';

import { getConfirmationMovementOptions } from '../bank-movement-usage/actions.server';
import type { MovementChoices, MovementDocumentKind, PaymentMovementOptions } from '../bank-movement-usage/types';

type Failure<R> = Extract<R, { ok: false }>;

interface Args<R extends ActionResult<unknown>> {
  kind: MovementDocumentKind;
  /** Confirma el documento; el motivo del rechazo vuelve en el resultado (en producción Next oculta lo que se lanza) */
  confirm: (documentId: string, choices: MovementChoices) => Promise<R>;
  successMessage: string;
  errorMessage: string;
  onDone: () => void;
  /** Rechazo con detalle propio (p. ej. ARCA): devuelve true si lo mostró, si no se avisa con un toast */
  onFailure?: (failure: Failure<R>) => boolean;
}

/**
 * Confirmar un documento ofreciendo antes los movimientos del banco que coinciden.
 * Sin candidatos confirma directo; con candidatos abre el diálogo de elección.
 */
export function useConfirmWithMovement<R extends ActionResult<unknown>>({
  kind,
  confirm,
  successMessage,
  errorMessage,
  onDone,
  onFailure,
}: Args<R>) {
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [options, setOptions] = useState<PaymentMovementOptions[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async (id: string, choices: MovementChoices) => {
    setBusy(true);
    try {
      const result = await confirm(id, choices);
      if (!result.ok) {
        if (!onFailure?.(result as Failure<R>)) toast.error(result.error);
        return;
      }
      toast.success(successMessage);
      onDone();
    } catch {
      toast.error(errorMessage);
    } finally {
      setBusy(false);
      setOptions([]);
      setDocumentId(null);
    }
  };

  /** Busca candidatos y confirma (con o sin diálogo) */
  const start = async (id: string) => {
    setBusy(true);
    let result: Awaited<ReturnType<typeof getConfirmationMovementOptions>>;
    try {
      result = await getConfirmationMovementOptions(kind, id);
    } catch {
      toast.error(errorMessage);
      return;
    } finally {
      setBusy(false);
    }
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
