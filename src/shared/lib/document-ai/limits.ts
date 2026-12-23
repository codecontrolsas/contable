import { DOCUMENT_AI_MESSAGES } from './errors';

// Sin dependencias del servidor: la pantalla valida lo mismo antes de enviar el archivo.

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** Hojas máximas de un resumen bancario (una imagen es una hoja). */
export const MAX_STATEMENT_PAGES = 8;

export const DOCUMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const EXTENSION_MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

/** Tipo del archivo. Algunos celulares no lo informan: ahí se deduce de la extensión, o queda ''. */
function documentType({ name, type }: Pick<File, 'name' | 'type'>): string {
  return type || (EXTENSION_MIME_TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? '');
}

/** El mismo archivo, con el tipo de su extensión si el navegador no lo informó. */
export function withDocumentType(file: File): File {
  const type = documentType(file);
  return type === file.type ? file : new File([file], file.name, { type });
}

/** Por qué no se puede enviar el archivo, o null si se puede. */
export function documentFileError(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  // El servidor revisa después el contenido.
  if (!DOCUMENT_MIME_TYPES.includes(documentType(file))) return DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE;
  return file.size > MAX_DOCUMENT_BYTES ? DOCUMENT_AI_MESSAGES.FILE_TOO_LARGE : null;
}
