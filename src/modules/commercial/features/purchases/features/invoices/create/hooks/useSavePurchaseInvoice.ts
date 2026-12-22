'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@/shared/lib/logger';
import { UserFacingError } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';
import { createPurchaseInvoice, updatePurchaseInvoice } from '../../list/actions.server';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import { attachPurchaseInvoiceFile } from '../reading-actions.server';
import { createSingleSave, type SavedInvoice } from '@/modules/commercial/shared/document-reading/single-save';

interface UseSavePurchaseInvoiceParams {
  mode: 'create' | 'edit';
  invoiceId?: string;
  /** Original para adjuntar a la factura nueva. */
  file?: File;
}

async function attachFile(invoiceId: string, file: File): Promise<boolean> {
  try {
    const formData = new FormData();
    formData.set('file', file);
    return (await attachPurchaseInvoiceFile(invoiceId, formData)).ok;
  } catch (error) {
    logger.error('No se pudo adjuntar el archivo a la factura de compra', {
      data: { invoiceId, error: describeError(error) },
    });
    return false;
  }
}

/** Guarda una sola vez y va al detalle; `isSaving` sigue en true hasta salir de la página. */
export function useSavePurchaseInvoice({ mode, invoiceId, file }: UseSavePurchaseInvoiceParams) {
  const router = useRouter();
  const editedId = mode === 'edit' ? invoiceId : undefined;
  const isEdit = editedId !== undefined;

  // El estado de la mutación llega un instante después del clic: esto frena el segundo.
  const [beginSave] = useState(() =>
    createSingleSave({
      save: async (data: PurchaseInvoiceFormInput) => {
        const result =
          editedId !== undefined
            ? await updatePurchaseInvoice(editedId, data)
            : await createPurchaseInvoice(data);
        if (!result.ok) throw new UserFacingError(result.error);
        return result.data.id;
      },
      attach: file && !isEdit ? (id) => attachFile(id, file) : undefined,
    })
  );

  const mutation = useMutation({
    mutationFn: (runSave: () => Promise<SavedInvoice>) => runSave(),
    onSuccess: ({ id, attached }) => {
      if (attached) {
        toast.success(`Factura de compra ${isEdit ? 'actualizada' : 'creada'} correctamente`);
      } else {
        toast.warning(
          'La factura se guardó, pero no se pudo adjuntar el archivo. Podés subirlo desde el detalle.',
          { duration: 10000 }
        );
      }
      router.push(`/dashboard/commercial/purchases/${id}`);
    },
    onError: (error) => {
      toast.error(
        error instanceof UserFacingError
          ? error.message
          : `Error al ${isEdit ? 'actualizar' : 'crear'} la factura`
      );
    },
  });

  return {
    save: (data: PurchaseInvoiceFormInput) => {
      const runSave = beginSave(data);
      if (runSave) mutation.mutate(runSave);
    },
    isSaving: mutation.isPending || mutation.isSuccess,
  };
}
