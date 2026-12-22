'use server';

import { attachDocumentFile, readDocumentFile } from '@/modules/commercial/shared/document-reading/document-actions.server';
import type { ReadInvoice } from '@/shared/lib/document-ai';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import type { ActionResult } from '@/shared/utils/action-result';

import type { ReadPurchaseInvoiceResult } from './reading.types';

/** Busca una factura ya cargada con el mismo CUIT del emisor, tipo y número, en la empresa activa. */
async function findDuplicate(
  companyId: string,
  reading: ReadInvoice
): Promise<{ id: string; fullNumber: string } | null> {
  const { voucherType, pointOfSale, number } = reading;
  const issuerTaxId = reading.issuer.taxId?.replace(/\D/g, '') ?? '';
  if (!voucherType || !pointOfSale || !number || !issuerTaxId) return null;

  // Los CUIT guardados pueden tener guiones: se acota por tipo y número y se compara solo con dígitos.
  const candidates = await prisma.purchaseInvoice.findMany({
    where: { companyId, voucherType, fullNumber: `${pointOfSale}-${number}` },
    select: { id: true, fullNumber: true, supplier: { select: { taxId: true } } },
    take: 50,
  });
  const match = candidates.find((invoice) => invoice.supplier.taxId.replace(/\D/g, '') === issuerTaxId);
  return match ? { id: match.id, fullNumber: match.fullNumber } : null;
}

/**
 * Lee una factura de compra con IA. FormData: `file` y, opcional, `alternative` (solo si el usuario
 * lo autorizó en pantalla). Nunca reintenta con otro modelo: ofrece la alternativa en la respuesta.
 */
export async function readPurchaseInvoiceFile(formData: FormData): Promise<ReadPurchaseInvoiceResult> {
  await checkPermission('commercial.purchases', 'create', { redirect: true });
  return readDocumentFile(formData, { noun: 'factura', findDuplicate: (reading, companyId) => findDuplicate(companyId, reading) });
}

/** Adjunta el archivo original a una factura de compra en borrador de la empresa activa. FormData: `file`. */
export async function attachPurchaseInvoiceFile(invoiceId: string, formData: FormData): Promise<ActionResult<null>> {
  await checkPermission('commercial.purchases', 'create', { redirect: true });
  return attachDocumentFile(invoiceId, formData, {
    noun: 'factura de compra',
    documentType: 'facturas-compra',
    findDraft: (id, companyId) =>
      prisma.purchaseInvoice.findFirst({
        where: { id, companyId, status: 'DRAFT' },
        select: { id: true, fullNumber: true, documentKey: true, company: { select: { name: true } } },
      }),
    saveAttachment: async (id, companyId, uploaded) =>
      (
        await prisma.purchaseInvoice.updateMany({
          where: { id, companyId, status: 'DRAFT', documentKey: null },
          data: { documentUrl: uploaded.url, documentKey: uploaded.key },
        })
      ).count,
    revalidate: [
      '/dashboard/commercial/invoices',
      '/dashboard/commercial/purchases',
      '/dashboard/commercial/treasury/receipts',
      '/dashboard/commercial/treasury/payment-orders',
    ],
  });
}
