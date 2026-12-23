import 'server-only';

import { extractText, getDocumentProxy } from 'unpdf';
import { DocumentAiError } from './errors';
import { MAX_DOCUMENT_BYTES } from './limits';
import { detectFileKind, prepareFile } from './prepare-file.server';
import type { DocumentAiConfig, DocumentInput } from './types';

/** Menos caracteres (sin espacios) que esto = hoja escaneada, sin texto real. */
const MIN_TEXT_CHARS = 40;

type PdfProxy = Awaited<ReturnType<typeof getDocumentProxy>>;

async function openPdf(file: Buffer): Promise<PdfProxy> {
  // pdf.js se queda con el buffer y puede dejarlo inutilizable: se le pasa una copia.
  return getDocumentProxy(new Uint8Array(file)).catch(() => {
    throw new DocumentAiError('UNREADABLE_PDF');
  });
}

function checkFile(file: Buffer): ReturnType<typeof detectFileKind> {
  if (file.length > MAX_DOCUMENT_BYTES) throw new DocumentAiError('FILE_TOO_LARGE');
  const kind = detectFileKind(file);
  if (!kind) throw new DocumentAiError('UNSUPPORTED_FILE');
  return kind;
}

/** Cantidad de hojas del archivo: las de un PDF, o 1 si es una imagen. */
export async function countDocumentPages(file: Buffer): Promise<number> {
  if (checkFile(file) !== 'pdf') return 1;
  return (await openPdf(file)).numPages;
}

/**
 * Prepara una hoja (índice desde 0) para el proveedor. Claude recibe el archivo completo, igual que
 * en una factura (la hoja se le pide en las instrucciones); los demás proveedores, solo el texto de esa hoja.
 */
export async function prepareStatementPage(
  file: Buffer,
  config: Pick<DocumentAiConfig, 'provider' | 'model'>,
  pageIndex: number
): Promise<DocumentInput> {
  // Todo proveedor que recibe texto (no Claude) lee solo el texto de la hoja pedida.
  if (config.provider === 'anthropic' || checkFile(file) !== 'pdf')
    return prepareFile(file, config);

  const pdf = await openPdf(file);
  const pages = await extractText(pdf, { mergePages: false })
    .then(({ text }) => text)
    .catch(() => {
      throw new DocumentAiError('UNREADABLE_PDF');
    });
  const text = pages[pageIndex];
  if (text === undefined) throw new DocumentAiError('NOT_READABLE');
  if (text.replace(/\s/g, '').length < MIN_TEXT_CHARS) throw new DocumentAiError('SCANNED_PDF');
  return { kind: 'text', text };
}
