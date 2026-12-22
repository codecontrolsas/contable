'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@/shared/lib/logger';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';
import { createSingleSave, type SavedInvoice } from './single-save';

interface AttachOriginal {
  /** Original para adjuntar a la factura recién guardada. */
  file: File;
  action: (invoiceId: string, formData: FormData) => Promise<ActionResult<null>>;
  /** Mensaje del log si falla. */
  failureLog: string;
}

interface UseSingleSaveInvoiceParams<T> {
  save: (data: T) => Promise<ActionResult<{ id: string }>>;
  attach?: AttachOriginal;
  successMessage: string;
  /** Si falla algo que no es un error para el usuario. */
  errorMessage: string;
  detailUrl: (invoiceId: string) => string;
}

async function attachFile(invoiceId: string, { file, action, failureLog }: AttachOriginal): Promise<boolean> {
  try {
    const formData = new FormData();
    formData.set('file', file);
    return (await action(invoiceId, formData)).ok;
  } catch (error) {
    logger.error(failureLog, { data: { invoiceId, error: describeError(error) } });
    return false;
  }
}

/**
 * Guarda una factura una sola vez (y adjunta el original) y va al detalle; `isSaving` sigue en
 * true hasta salir de la página. Si falla solo el adjunto, la factura ya está guardada: avisa y sigue.
 */
export function useSingleSaveInvoice<T>({
  save,
  attach,
  successMessage,
  errorMessage,
  detailUrl,
}: UseSingleSaveInvoiceParams<T>) {
  const router = useRouter();

  // El estado de la mutación llega un instante después del clic: esto frena el segundo.
  const [beginSave] = useState(() =>
    createSingleSave({
      save: async (data: T) => {
        const result = await save(data);
        if (!result.ok) throw new UserFacingError(result.error);
        return result.data.id;
      },
      attach: attach ? (id) => attachFile(id, attach) : undefined,
    })
  );

  const mutation = useMutation({
    mutationFn: (runSave: () => Promise<SavedInvoice>) => runSave(),
    onSuccess: ({ id, attached }) => {
      if (attached) {
        toast.success(successMessage);
      } else {
        toast.warning(
          'La factura se guardó, pero no se pudo adjuntar el archivo. Podés subirlo desde el detalle.',
          { duration: 10000 }
        );
      }
      router.push(detailUrl(id));
    },
    onError: (error) => {
      toast.error(error instanceof UserFacingError ? error.message : errorMessage);
    },
  });

  return {
    save: (data: T) => {
      const runSave = beginSave(data);
      if (runSave) mutation.mutate(runSave);
    },
    isSaving: mutation.isPending || mutation.isSuccess,
  };
}
