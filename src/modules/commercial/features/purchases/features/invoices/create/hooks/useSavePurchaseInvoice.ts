'use client';

import { useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@/shared/lib/logger';
import { createPurchaseInvoice, updatePurchaseInvoice } from '../../list/actions.server';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import { attachPurchaseInvoiceFile } from '../reading-actions.server';

interface UseSavePurchaseInvoiceParams {
  mode: 'create' | 'edit';
  invoiceId?: string;
  /** Original para adjuntar a la factura nueva. */
  file?: File;
}

/** La factura ya existe cuando se adjunta: un fallo acá se informa, nunca se vuelve a crear. */
async function attachFile(invoiceId: string, file: File): Promise<boolean> {
  try {
    const formData = new FormData();
    formData.set('file', file);
    return (await attachPurchaseInvoiceFile(invoiceId, formData)).ok;
  } catch (error) {
    logger.error('No se pudo adjuntar el archivo a la factura de compra', {
      data: { invoiceId, error: error instanceof Error ? error.name : typeof error },
    });
    return false;
  }
}

/** Guarda una sola vez y va al detalle; `isSaving` sigue en true hasta salir de la página. */
export function useSavePurchaseInvoice({ mode, invoiceId, file }: UseSavePurchaseInvoiceParams) {
  const router = useRouter();
  // El estado de la mutación llega un instante después del clic: esto frena el segundo.
  const started = useRef(false);
  const isEdit = mode === 'edit' && Boolean(invoiceId);

  const mutation = useMutation({
    mutationFn: async (data: PurchaseInvoiceFormInput) => {
      if (mode === 'edit' && invoiceId) {
        return { id: (await updatePurchaseInvoice(invoiceId, data)).id, attached: true };
      }
      const { id } = await createPurchaseInvoice(data);
      return { id, attached: file ? await attachFile(id, file) : true };
    },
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
      started.current = false;
      toast.error(
        error instanceof Error
          ? error.message
          : `Error al ${isEdit ? 'actualizar' : 'crear'} la factura`
      );
    },
  });

  return {
    save: (data: PurchaseInvoiceFormInput) => {
      if (started.current) return;
      started.current = true;
      mutation.mutate(data);
    },
    isSaving: mutation.isPending || mutation.isSuccess,
  };
}
