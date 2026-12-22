'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@/shared/lib/logger';
import { UserFacingError } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';
import {
  createSingleSave,
  type SavedInvoice,
} from '@/modules/commercial/shared/document-reading/single-save';
import type { TotalCheck } from '@/modules/commercial/shared/document-reading/types';
import { checkSalePrintedTotal, issuedInvoiceInput } from '../../shared/issued-invoice';
import type { InvoiceFormInput } from '../../shared/validators';
import { createIssuedInvoice } from '../issued-actions.server';
import { attachSalesInvoiceFile } from '../reading-actions.server';

async function attachFile(invoiceId: string, file: File): Promise<boolean> {
  try {
    const formData = new FormData();
    formData.set('file', file);
    return (await attachSalesInvoiceFile(invoiceId, formData)).ok;
  } catch (error) {
    logger.error('No se pudo adjuntar el archivo a la factura de venta', {
      data: { invoiceId, error: describeError(error) },
    });
    return false;
  }
}

interface UseSaveIssuedInvoiceParams {
  /** Original para adjuntar a la factura nueva. */
  file?: File;
}

/**
 * Guarda una factura ya emitida una sola vez y va al detalle; `isSaving` sigue en true hasta
 * salir de la página. Si el total no coincide con el impreso, primero pide confirmar.
 */
export function useSaveIssuedInvoice({ file }: UseSaveIssuedInvoiceParams) {
  const router = useRouter();
  // Factura válida con un total distinto del impreso, a la espera de confirmación
  const [mismatch, setMismatch] = useState<{ data: InvoiceFormInput; check: TotalCheck } | null>(
    null
  );

  // El estado de la mutación llega un instante después del clic: esto frena el segundo.
  const [beginSave] = useState(() =>
    createSingleSave({
      save: async (data: InvoiceFormInput) => {
        const result = await createIssuedInvoice(issuedInvoiceInput(data));
        if (!result.ok) throw new UserFacingError(result.error);
        return result.data.id;
      },
      attach: file ? (id) => attachFile(id, file) : undefined,
    })
  );

  const mutation = useMutation({
    mutationFn: (runSave: () => Promise<SavedInvoice>) => runSave(),
    onSuccess: ({ id, attached }) => {
      if (attached) {
        toast.success('Factura de venta guardada correctamente');
      } else {
        toast.warning(
          'La factura se guardó, pero no se pudo adjuntar el archivo. Podés subirlo desde el detalle.',
          { duration: 10000 }
        );
      }
      router.push(`/dashboard/commercial/invoices/${id}`);
    },
    onError: (error) => {
      toast.error(error instanceof UserFacingError ? error.message : 'Error al guardar la factura');
    },
  });

  const save = (data: InvoiceFormInput) => {
    setMismatch(null);
    const runSave = beginSave(data);
    if (runSave) mutation.mutate(runSave);
  };

  return {
    submit: (data: InvoiceFormInput) => {
      const check = checkSalePrintedTotal(data);
      if (check && !check.matches) {
        setMismatch({ data, check });
        return;
      }
      save(data);
    },
    mismatch: mismatch?.check ?? null,
    confirmMismatch: () => mismatch && save(mismatch.data),
    closeMismatch: () => setMismatch(null),
    isSaving: mutation.isPending || mutation.isSuccess,
  };
}
