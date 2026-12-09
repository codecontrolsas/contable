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

const CLIENT_DETAIL_PATH = '/dashboard/company/commercial/clients';

async function requireCompanyId() {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');
  return companyId;
}

/** Documentos de un cliente, del más nuevo al más viejo */
export async function getClientAttachments(clientId: string): Promise<AttachmentItem[]> {
  await checkPermission('commercial.clients', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  const rows = await prisma.contractorAttachment.findMany({
    where: { contractorId: clientId, companyId },
    select: { id: true, fileName: true, fileSize: true, uploadedBy: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  return toAttachmentItems(rows);
}

/** Sube un documento a un cliente. FormData: `clientId`, `file`. */
export async function uploadClientAttachment(formData: FormData): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.clients', 'update', { redirect: true });
  const clientId = String(formData.get('clientId') ?? '');

  return toActionResult(
    async () => {
      const companyId = await requireCompanyId();
      const userId = await getCurrentUserId();
      if (!userId) throw new UserFacingError('Tu sesión expiró. Volvé a ingresar.');

      const client = await prisma.contractor.findFirst({
        where: { id: clientId, companyId },
        select: { id: true, name: true, company: { select: { name: true } } },
      });
      if (!client) throw new UserFacingError('Cliente no encontrado');

      const { fileName, mimeType, buffer } = await readAttachmentUpload(formData, 'document');
      const folder = `${slugify(client.company.name)}/comercial/clientes/${slugify(client.name)}/documentos`;
      const result = await uploadFile(buffer, fileName, { folder, contentType: mimeType });

      const attachment = await prisma.contractorAttachment.create({
        data: {
          contractorId: clientId,
          companyId,
          fileName,
          fileKey: result.key,
          fileSize: buffer.length,
          mimeType,
          uploadedBy: userId,
        },
        select: { id: true },
      });

      logger.info('Documento de cliente subido', { data: { clientId, attachmentId: attachment.id } });
      revalidatePath(`${CLIENT_DETAIL_PATH}/${clientId}`);
      return attachment;
    },
    'No se pudo subir el archivo',
    (error) => logger.error('Error al subir documento de cliente', { data: { clientId, error } }),
  );
}

/** Elimina un documento de cliente (registro y archivo) */
export async function deleteClientAttachment(attachmentId: string): Promise<ActionResult<null>> {
  await checkPermission('commercial.clients', 'delete', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await requireCompanyId();
      const attachment = await prisma.contractorAttachment.findFirst({
        where: { id: attachmentId, companyId },
        select: { id: true, contractorId: true, fileKey: true },
      });
      if (!attachment) throw new UserFacingError('Documento no encontrado');

      await deleteStoredFileSafely(attachment.fileKey);
      await prisma.contractorAttachment.delete({ where: { id: attachment.id } });

      logger.info('Documento de cliente eliminado', { data: { attachmentId } });
      revalidatePath(`${CLIENT_DETAIL_PATH}/${attachment.contractorId}`);
      return null;
    },
    'No se pudo eliminar el archivo',
    (error) => logger.error('Error al eliminar documento de cliente', { data: { attachmentId, error } }),
  );
}

/** URL para ver o descargar un documento de cliente */
export async function getClientAttachmentUrl(attachmentId: string): Promise<ActionResult<string>> {
  await checkPermission('commercial.clients', 'view', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await requireCompanyId();
      const attachment = await prisma.contractorAttachment.findFirst({
        where: { id: attachmentId, companyId },
        select: { fileKey: true },
      });
      if (!attachment) throw new UserFacingError('Documento no encontrado');
      return getPresignedDownloadUrl(attachment.fileKey);
    },
    'No se pudo abrir el archivo',
    (error) => logger.error('Error al obtener URL de documento de cliente', { data: { attachmentId, error } }),
  );
}
