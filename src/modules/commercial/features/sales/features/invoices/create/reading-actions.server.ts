'use server';

import { attachDocumentFile, readDocumentFile } from '@/modules/commercial/shared/document-reading/document-actions.server';
import type { ReadInvoice } from '@/shared/lib/document-ai';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import type { ActionResult } from '@/shared/utils/action-result';

import type { ReadSalesInvoiceResult } from './reading.types';

/** Busca una factura ya cargada en el mismo punto de venta activo, con el mismo tipo y número. */
async function findDuplicate(
  companyId: string,
  reading: ReadInvoice
): Promise<{ id: string; fullNumber: string } | null> {
  const { voucherType } = reading;
  const pointOfSaleNumber = Number(reading.pointOfSale);
  const number = Number(reading.number);
  if (!voucherType || !reading.pointOfSale || !reading.number) return null;
  if (!Number.isInteger(pointOfSaleNumber) || !Number.isInteger(number)) return null;

  const pointOfSale = await prisma.salesPointOfSale.findFirst({
    where: { companyId, number: pointOfSaleNumber, isActive: true },
    select: { id: true },
  });
  if (!pointOfSale) return null;

  return prisma.salesInvoice.findFirst({
    where: { companyId, pointOfSaleId: pointOfSale.id, voucherType, number },
    select: { id: true, fullNumber: true },
  });
}

/**
 * Lee una factura de venta ya emitida con IA. FormData: `file` y, opcional, `alternative` (solo si
 * el usuario lo autorizó en pantalla). Nunca reintenta con otro modelo: ofrece la alternativa.
 */
export async function readSalesInvoiceFile(formData: FormData): Promise<ReadSalesInvoiceResult> {
  await checkPermission('commercial.invoices', 'create', { redirect: true });
  return readDocumentFile(formData, { noun: 'factura de venta', findDuplicate: (reading, companyId) => findDuplicate(companyId, reading) });
}

/** Adjunta el archivo original a una factura de venta en borrador de la empresa activa. FormData: `file`. */
export async function attachSalesInvoiceFile(invoiceId: string, formData: FormData): Promise<ActionResult<null>> {
  await checkPermission('commercial.invoices', 'create', { redirect: true });
  return attachDocumentFile(invoiceId, formData, {
    noun: 'factura de venta',
    documentType: 'facturas-venta',
    findDraft: (id, companyId) =>
      prisma.salesInvoice.findFirst({
        where: { id, companyId, status: 'DRAFT' },
        select: { id: true, fullNumber: true, documentKey: true, company: { select: { name: true } } },
      }),
    saveAttachment: async (id, companyId, uploaded) =>
      (
        await prisma.salesInvoice.updateMany({
          where: { id, companyId, status: 'DRAFT', documentKey: null },
          data: { documentUrl: uploaded.url, documentKey: uploaded.key },
        })
      ).count,
    revalidate: ['/dashboard/commercial/invoices'],
  });
}
