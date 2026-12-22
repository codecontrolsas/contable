import 'server-only';

import {
  DOCUMENT_AI_MESSAGES,
  MAX_DOCUMENT_BYTES,
  getDocumentAiConfig,
  type DocumentAiAlternative,
  type DocumentAiError,
} from '@/shared/lib/document-ai';
import { UserFacingError } from '@/shared/utils/action-result';

import type { OfferedAlternative } from './types';

const ALTERNATIVES: readonly DocumentAiAlternative[] = ['anthropic', 'anthropic-backup'];
const ALTERNATIVE_LABELS: Record<DocumentAiAlternative, string> = {
  anthropic: 'Claude',
  'anthropic-backup': 'Claude Opus 4.8',
};

/** Valida el campo `file` del FormData (viene del cliente). */
export function readUploadedFile(formData: FormData): File {
  const file = formData.get('file');
  if (!(file instanceof File)) throw new UserFacingError('No se recibió ningún archivo');
  if (file.size <= 0) throw new UserFacingError('El archivo está vacío');
  if (file.size > MAX_DOCUMENT_BYTES) throw new UserFacingError(DOCUMENT_AI_MESSAGES.FILE_TOO_LARGE);
  return file;
}

/** `alternative` ausente = proveedor configurado; cualquier otro valor distinto de los dos conocidos se rechaza. */
export function parseAlternative(formData: FormData): DocumentAiAlternative | undefined {
  const raw = formData.get('alternative');
  if (raw === null) return undefined;
  const alternative = ALTERNATIVES.find((candidate) => candidate === raw);
  if (!alternative) throw new UserFacingError('La opción de lectura no es válida');
  return alternative;
}

/**
 * Qué alternativa se le ofrece al usuario tras un fallo. Solo se ofrece (nunca se usa sola) y
 * únicamente con clave de Claude configurada.
 */
export function offerAlternative(
  code: DocumentAiError['code'],
  alternative: DocumentAiAlternative | undefined
): OfferedAlternative | null {
  const used = getDocumentAiConfig(alternative);
  if (!used) return null;

  let offered: DocumentAiAlternative | null = null;
  if (code === 'SCANNED_PDF' && used.provider !== 'anthropic') offered = 'anthropic';
  if (code === 'REFUSED') {
    const backup = getDocumentAiConfig('anthropic-backup');
    if (backup && !(backup.provider === used.provider && backup.model === used.model)) {
      offered = 'anthropic-backup';
    }
  }
  if (!offered || !getDocumentAiConfig(offered)) return null;
  return { id: offered, label: ALTERNATIVE_LABELS[offered] };
}
