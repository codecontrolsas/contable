import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { deleteFile } from '@/shared/lib/storage';
import {
  resolveAttachmentMimeType,
  validateAttachmentFile,
  type AttachmentItem,
  type AttachmentKind,
} from '@/shared/utils/attachments';
import { UserFacingError } from '@/shared/utils/action-result';

/** Lee y valida el archivo del FormData (campo `file`). Lanza Error con mensaje para el usuario. */
export async function readAttachmentUpload(formData: FormData, kind: AttachmentKind) {
  const file = formData.get('file');
  if (!(file instanceof File)) throw new UserFacingError('No se recibió ningún archivo');

  const error = validateAttachmentFile(file, kind);
  if (error) throw new UserFacingError(error);

  return {
    fileName: file.name,
    mimeType: resolveAttachmentMimeType(file),
    buffer: Buffer.from(await file.arrayBuffer()),
  };
}

/** Borra un archivo del storage sin interrumpir el flujo si falla */
export async function deleteStoredFileSafely(key: string) {
  try {
    await deleteFile(key);
  } catch (error) {
    logger.warn('No se pudo eliminar archivo de storage', { data: { key, error } });
  }
}

/** Convierte filas de adjuntos en AttachmentItem resolviendo el nombre de quien subió cada uno */
export async function toAttachmentItems(
  rows: Array<{ id: string; fileName: string; fileSize: number | null; uploadedBy: string; createdAt: Date }>,
): Promise<AttachmentItem[]> {
  const userIds = [...new Set(rows.map((row) => row.uploadedBy).filter(Boolean))];
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(users.map((user) => [user.id, user.name]));

  return rows.map((row) => ({
    id: row.id,
    fileName: row.fileName,
    fileSize: row.fileSize,
    uploadedByName: names.get(row.uploadedBy) ?? null,
    createdAt: row.createdAt,
  }));
}
