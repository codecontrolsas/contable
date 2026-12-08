/**
 * Validación compartida de archivos adjuntos (presupuestos y documentos de clientes).
 * Se usa del lado del cliente (antes de subir) y del servidor (al recibir el FormData).
 */

export const ATTACHMENT_MAX_SIZE = 10 * 1024 * 1024;

export const ATTACHMENT_TYPES = {
  pdf: ['application/pdf'],
  document: ['application/pdf', 'image/jpeg', 'image/png'],
} as const;

export type AttachmentKind = keyof typeof ATTACHMENT_TYPES;

/** Valor del atributo `accept` del input de archivos */
export const ATTACHMENT_ACCEPT: Record<AttachmentKind, string> = {
  pdf: '.pdf,application/pdf',
  document: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
};

/** Texto de ayuda con los tipos y el tamaño permitidos */
export const ATTACHMENT_HELP: Record<AttachmentKind, string> = {
  pdf: 'Solo PDF, hasta 10 MB',
  document: 'PDF, JPG o PNG, hasta 10 MB',
};

/** Adjunto tal como lo consume la UI */
export interface AttachmentItem {
  id: string;
  fileName: string;
  fileSize: number | null;
  uploadedByName: string | null;
  createdAt: Date;
}

const TYPE_ERRORS: Record<AttachmentKind, string> = {
  pdf: 'Solo se permiten archivos PDF',
  document: 'Solo se permiten archivos PDF, JPG o PNG',
};

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Tipo MIME efectivo: el informado o, si viene vacío, el deducido por la extensión */
export function resolveAttachmentMimeType(file: { name: string; type: string }): string {
  if (file.type) return file.type;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? '';
}

/** Devuelve un mensaje de error en español o null si el archivo es válido */
export function validateAttachmentFile(
  file: { name: string; type: string; size: number },
  kind: AttachmentKind,
): string | null {
  if (file.size <= 0) return 'El archivo está vacío';

  const allowed: readonly string[] = ATTACHMENT_TYPES[kind];
  if (!allowed.includes(resolveAttachmentMimeType(file))) return TYPE_ERRORS[kind];

  if (file.size > ATTACHMENT_MAX_SIZE) return 'El archivo supera el máximo de 10 MB';

  return null;
}
