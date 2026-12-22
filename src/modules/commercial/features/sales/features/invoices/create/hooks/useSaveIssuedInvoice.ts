'use client';

import { useState } from 'react';
import type { TotalCheck } from '@/modules/commercial/shared/document-reading/types';
import { useSingleSaveInvoice } from '@/modules/commercial/shared/document-reading/useSingleSaveInvoice';
import { checkSalePrintedTotal, issuedInvoiceInput } from '../../shared/issued-invoice';
import type { InvoiceFormInput } from '../../shared/validators';
import { createIssuedInvoice } from '../issued-actions.server';
import { attachSalesInvoiceFile } from '../reading-actions.server';

interface UseSaveIssuedInvoiceParams {
  /** Original para adjuntar a la factura nueva. */
  file?: File;
}

/**
 * Guarda una factura ya emitida una sola vez y va al detalle; `isSaving` sigue en true hasta
 * salir de la página. Si el total no coincide con el impreso, primero pide confirmar.
 */
export function useSaveIssuedInvoice({ file }: UseSaveIssuedInvoiceParams) {
  // Factura válida con un total distinto del impreso, a la espera de confirmación
  const [mismatch, setMismatch] = useState<{ data: InvoiceFormInput; check: TotalCheck } | null>(
    null
  );
  const { save: saveOnce, isSaving } = useSingleSaveInvoice({
    save: (data: InvoiceFormInput) => createIssuedInvoice(issuedInvoiceInput(data)),
    attach: file
      ? {
          file,
          action: attachSalesInvoiceFile,
          failureLog: 'No se pudo adjuntar el archivo a la factura de venta',
        }
      : undefined,
    successMessage: 'Factura de venta guardada correctamente',
    errorMessage: 'Error al guardar la factura',
    detailUrl: (id) => `/dashboard/commercial/invoices/${id}`,
  });

  const save = (data: InvoiceFormInput) => {
    setMismatch(null);
    saveOnce(data);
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
    isSaving,
  };
}
