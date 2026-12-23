import 'server-only';

import { extractText, getDocumentProxy } from 'unpdf';
import { DocumentAiError } from './errors';
import { MAX_DOCUMENT_BYTES } from './limits';
import { modelReadsImages } from './models';
import type { DocumentAiConfig, DocumentInput } from './types';

/** Menos caracteres (sin espacios) que esto = PDF escaneado, sin texto real. */
const MIN_TEXT_CHARS = 40;
/**
 * Tamaño máximo de una imagen para la API de Claude: 10 MB ya codificada en base64 (unos 7,5 MB
 * del archivo). Más grande, la API la rechaza con un error que no le dice nada al usuario.
 */
const CLAUDE_MAX_IMAGE_BASE64_BYTES = 10 * 1024 * 1024;

const base64Length = (bytes: number): number => Math.ceil(bytes / 3) * 4;

export type FileKind = 'pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

function startsWith(file: Buffer, bytes: number[], offset = 0): boolean {
  return bytes.every((b, i) => file[offset + i] === b);
}

/** Detecta el tipo por los primeros bytes; el nombre o la extensión no cuentan. */
export function detectFileKind(file: Buffer): FileKind | null {
  if (startsWith(file, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (startsWith(file, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(file, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(file, [0x52, 0x49, 0x46, 0x46]) && startsWith(file, [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp'; // RIFF....WEBP
  }
  return null;
}

/** Abre el PDF (detecta daño o contraseña) y devuelve su texto si hace falta. */
async function readPdf(file: Buffer, needText: boolean): Promise<string> {
  // pdf.js se queda con el buffer y puede dejarlo inutilizable: se le pasa una copia.
  const pdf = await getDocumentProxy(new Uint8Array(file)).catch(() => {
    throw new DocumentAiError('UNREADABLE_PDF');
  });
  try {
    if (!needText) return '';
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  } catch {
    throw new DocumentAiError('UNREADABLE_PDF');
  }
}

/**
 * Prepara el archivo subido para el proveedor: Claude recibe el PDF tal cual; el resto (MiniMax, Grok,
 * DeepSeek), el texto extraído. Las imágenes van en base64, salvo con un modelo que no las lee.
 */
export async function prepareFile(
  file: Buffer,
  config: Pick<DocumentAiConfig, 'provider' | 'model'>
): Promise<DocumentInput> {
  const { provider } = config;
  if (file.length > MAX_DOCUMENT_BYTES) throw new DocumentAiError('FILE_TOO_LARGE');
  const kind = detectFileKind(file);
  if (!kind) throw new DocumentAiError('UNSUPPORTED_FILE');

  if (kind !== 'pdf') {
    if (!modelReadsImages(provider, config.model)) throw new DocumentAiError('MODEL_NO_IMAGES');
    if (provider === 'anthropic' && base64Length(file.length) > CLAUDE_MAX_IMAGE_BASE64_BYTES) {
      throw new DocumentAiError('IMAGE_TOO_LARGE');
    }
    return { kind: 'image', mediaType: kind, base64: file.toString('base64') };
  }

  const text = await readPdf(file, provider !== 'anthropic');
  if (provider === 'anthropic') return { kind: 'pdf', base64: file.toString('base64') };

  if (text.replace(/\s/g, '').length < MIN_TEXT_CHARS) throw new DocumentAiError('SCANNED_PDF');
  return { kind: 'text', text };
}
