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
export async function uploadClientAttachment(formData: FormData): Promise<{ id: string }> {
  await checkPermission('commercial.clients', 'update', { redirect: true });
  const companyId = await requireCompanyId();
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('No autenticado');

  const clientId = String(formData.get('clientId') ?? '');
  const client = await prisma.contractor.findFirst({
    where: { id: clientId, companyId },
    select: { id: true, name: true, company: { select: { name: true } } },
  });
  if (!client) throw new Error('Cliente no encontrado');

  const { fileName, mimeType, buffer } = await readAttachmentUpload(formData, 'document');

  try {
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
  } catch (error) {
    logger.error('Error al subir documento de cliente', { data: { clientId, error } });
    throw new Error('No se pudo subir el archivo');
  }
}

/** Elimina un documento de cliente (registro y archivo) */
export async function deleteClientAttachment(attachmentId: string): Promise<void> {
  await checkPermission('commercial.clients', 'delete', { redirect: true });
  const companyId = await requireCompanyId();

  const attachment = await prisma.contractorAttachment.findFirst({
    where: { id: attachmentId, companyId },
    select: { id: true, contractorId: true, fileKey: true },
  });
  if (!attachment) throw new Error('Documento no encontrado');

  await deleteStoredFileSafely(attachment.fileKey);
  await prisma.contractorAttachment.delete({ where: { id: attachment.id } });

  logger.info('Documento de cliente eliminado', { data: { attachmentId } });
  revalidatePath(`${CLIENT_DETAIL_PATH}/${attachment.contractorId}`);
}

/** URL para ver o descargar un documento de cliente */
export async function getClientAttachmentUrl(attachmentId: string): Promise<string> {
  await checkPermission('commercial.clients', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  const attachment = await prisma.contractorAttachment.findFirst({
    where: { id: attachmentId, companyId },
    select: { fileKey: true },
  });
  if (!attachment) throw new Error('Documento no encontrado');

  return getPresignedDownloadUrl(attachment.fileKey);
}
