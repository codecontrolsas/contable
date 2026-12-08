'use server';

import { revalidatePath } from 'next/cache';

import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { getPresignedDownloadUrl, uploadFile } from '@/shared/lib/storage';
import { slugify } from '@/shared/config/storage.config';
import {
  deleteStoredFileSafely,
  readAttachmentUpload,
  toAttachmentItems,
} from '@/shared/lib/attachments.server';
import type { AttachmentItem } from '@/shared/utils/attachments';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';

const QUOTE_DETAIL_PATH = '/dashboard/company/commercial/quotes';

async function requireCompanyId() {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');
  return companyId;
}

/** Adjuntos de un presupuesto, del más nuevo al más viejo */
export async function getQuoteAttachments(quoteId: string): Promise<AttachmentItem[]> {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  const rows = await prisma.quoteAttachment.findMany({
    where: { quoteId, quote: { companyId } },
    select: { id: true, fileName: true, fileSize: true, uploadedBy: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  return toAttachmentItems(rows);
}

/** Sube un PDF a un presupuesto. FormData: `quoteId`, `file`. */
export async function uploadQuoteAttachment(formData: FormData): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.quotes', 'update', { redirect: true });
  const quoteId = String(formData.get('quoteId') ?? '');

  return toActionResult(
    async () => {
      const companyId = await requireCompanyId();
      const userId = await getCurrentUserId();
      if (!userId) throw new UserFacingError('Tu sesión expiró. Volvé a ingresar.');

      const quote = await prisma.quote.findFirst({
        where: { id: quoteId, companyId },
        select: { id: true, number: true, company: { select: { name: true } } },
      });
      if (!quote) throw new UserFacingError('Presupuesto no encontrado');

      const { fileName, mimeType, buffer } = await readAttachmentUpload(formData, 'pdf');
      const folder = `${slugify(quote.company.name)}/comercial/presupuestos/${slugify(quote.number)}`;
      const result = await uploadFile(buffer, fileName, { folder, contentType: mimeType });

      const attachment = await prisma.quoteAttachment.create({
        data: { quoteId, fileName, fileKey: result.key, fileSize: buffer.length, mimeType, uploadedBy: userId },
        select: { id: true },
      });

      logger.info('Adjunto de presupuesto subido', { data: { quoteId, attachmentId: attachment.id } });
      revalidatePath(`${QUOTE_DETAIL_PATH}/${quoteId}`);
      return attachment;
    },
    'No se pudo subir el archivo',
    (error) => logger.error('Error al subir adjunto de presupuesto', { data: { quoteId, error } }),
  );
}

/** Elimina un adjunto de presupuesto (registro y archivo) */
export async function deleteQuoteAttachment(attachmentId: string): Promise<ActionResult<null>> {
  await checkPermission('commercial.quotes', 'update', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await requireCompanyId();
      const attachment = await prisma.quoteAttachment.findFirst({
        where: { id: attachmentId, quote: { companyId } },
        select: { id: true, quoteId: true, fileKey: true },
      });
      if (!attachment) throw new UserFacingError('Adjunto no encontrado');

      await deleteStoredFileSafely(attachment.fileKey);
      await prisma.quoteAttachment.delete({ where: { id: attachment.id } });

      logger.info('Adjunto de presupuesto eliminado', { data: { attachmentId } });
      revalidatePath(`${QUOTE_DETAIL_PATH}/${attachment.quoteId}`);
      return null;
    },
    'No se pudo eliminar el archivo',
    (error) => logger.error('Error al eliminar adjunto de presupuesto', { data: { attachmentId, error } }),
  );
}

/** URL para ver o descargar un adjunto de presupuesto */
export async function getQuoteAttachmentUrl(attachmentId: string): Promise<ActionResult<string>> {
  await checkPermission('commercial.quotes', 'view', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await requireCompanyId();
      const attachment = await prisma.quoteAttachment.findFirst({
        where: { id: attachmentId, quote: { companyId } },
        select: { fileKey: true },
      });
      if (!attachment) throw new UserFacingError('Adjunto no encontrado');
      return getPresignedDownloadUrl(attachment.fileKey);
    },
    'No se pudo abrir el archivo',
    (error) => logger.error('Error al obtener URL de adjunto de presupuesto', { data: { attachmentId, error } }),
  );
}
