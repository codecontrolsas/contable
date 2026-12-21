import { DOCUMENT_AI_MESSAGES } from './errors';

// Sin dependencias del servidor: la pantalla valida lo mismo antes de enviar el archivo.

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const DOCUMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const DOCUMENT_EXTENSION = /\.(?:jpe?g|png|webp|pdf)$/i;

/** Por qué no se puede enviar el archivo, o null si se puede. */
export function documentFileError(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  // Algunos celulares no informan el tipo: ahí se mira la extensión y el servidor revisa el contenido.
  const supported = file.type
    ? DOCUMENT_MIME_TYPES.includes(file.type)
    : DOCUMENT_EXTENSION.test(file.name);
  if (!supported) return DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE;
  return file.size > MAX_DOCUMENT_BYTES ? DOCUMENT_AI_MESSAGES.FILE_TOO_LARGE : null;
}
