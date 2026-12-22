'use client';

import { useSingleSaveInvoice } from '@/modules/commercial/shared/document-reading/useSingleSaveInvoice';
import { issuedInvoiceInput } from '../../shared/issued-invoice';
import type { InvoiceFormInput } from '../../shared/validators';
import { updateIssuedInvoice } from '../issued-actions.server';

/**
 * Guarda la corrección de una factura emitida en borrador una sola vez y va al detalle;
 * `isSaving` sigue en true hasta salir de la página.
 */
export function useUpdateIssuedInvoice(invoiceId: string) {
  return useSingleSaveInvoice({
    save: (data: InvoiceFormInput) => updateIssuedInvoice(invoiceId, issuedInvoiceInput(data)),
    successMessage: 'Factura actualizada correctamente',
    errorMessage: 'Error al guardar la factura',
    detailUrl: (id) => `/dashboard/commercial/invoices/${id}`,
  });
}
