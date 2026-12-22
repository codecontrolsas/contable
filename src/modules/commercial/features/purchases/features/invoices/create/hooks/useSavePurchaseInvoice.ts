'use client';

import { createPurchaseInvoice, updatePurchaseInvoice } from '../../list/actions.server';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import { attachPurchaseInvoiceFile } from '../reading-actions.server';
import { useSingleSaveInvoice } from '@/modules/commercial/shared/document-reading/useSingleSaveInvoice';

interface UseSavePurchaseInvoiceParams {
  mode: 'create' | 'edit';
  invoiceId?: string;
  /** Original para adjuntar a la factura nueva. */
  file?: File;
}

/** Guarda una sola vez y va al detalle; `isSaving` sigue en true hasta salir de la página. */
export function useSavePurchaseInvoice({ mode, invoiceId, file }: UseSavePurchaseInvoiceParams) {
  const editedId = mode === 'edit' ? invoiceId : undefined;
  const isEdit = editedId !== undefined;

  return useSingleSaveInvoice({
    save: (data: PurchaseInvoiceFormInput) =>
      editedId !== undefined ? updatePurchaseInvoice(editedId, data) : createPurchaseInvoice(data),
    attach:
      file && !isEdit
        ? {
            file,
            action: attachPurchaseInvoiceFile,
            failureLog: 'No se pudo adjuntar el archivo a la factura de compra',
          }
        : undefined,
    successMessage: `Factura de compra ${isEdit ? 'actualizada' : 'creada'} correctamente`,
    errorMessage: `Error al ${isEdit ? 'actualizar' : 'crear'} la factura`,
    detailUrl: (id) => `/dashboard/commercial/purchases/${id}`,
  });
}
