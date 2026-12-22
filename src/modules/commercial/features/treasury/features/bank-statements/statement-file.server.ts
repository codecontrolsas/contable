import 'server-only';

import { buildCommercialDocumentPath } from '@/shared/config/storage.config';

/** Nombre que deja uploadFile para "resumen.{ext}": resumen-{milisegundos}-{azar}.{ext} */
const STATEMENT_FILE_NAME = /^resumen-(\d+)-[a-z0-9]*\.(pdf|jpg|png|webp)$/;

/** Carpeta del storage donde se suben los resúmenes de una cuenta bancaria. */
export function statementFolder(companyName: string, accountNumber: string): string {
  return buildCommercialDocumentPath({
    companyName,
    documentType: 'resumenes-bancarios',
    documentNumber: accountNumber,
    filename: 'resumen',
  })
    .split('/')
    .slice(0, -1)
    .join('/'); // solo la carpeta: uploadFile arma el nombre único
}

/**
 * Si la clave es un resumen subido a esa carpeta, devuelve cuándo se subió; si no (otra empresa,
 * otra cuenta, otro archivo o un camino armado a mano), null. La clave viene del cliente.
 */
export function parseStatementKey(key: string, folder: string): { uploadedAt: Date } | null {
  if (!key.startsWith(`${folder}/`)) return null;
  const match = STATEMENT_FILE_NAME.exec(key.slice(folder.length + 1));
  return match ? { uploadedAt: new Date(Number(match[1])) } : null;
}
