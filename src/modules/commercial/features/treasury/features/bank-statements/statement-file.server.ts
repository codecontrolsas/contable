import 'server-only';

import { buildCommercialDocumentPath } from '@/shared/config/storage.config';

/** Nombre que deja uploadFile para "resumen.{ext}": resumen-{milisegundos}-{azar}.{ext} */
const STATEMENT_FILE_NAME = /^resumen-\d+-[a-z0-9]*\.(pdf|jpg|png|webp)$/;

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
 * La clave es un resumen subido a esa carpeta (no de otra empresa, otra cuenta, otro archivo ni un
 * camino armado a mano). La clave viene del cliente.
 */
export function isStatementKey(key: string, folder: string): boolean {
  return key.startsWith(`${folder}/`) && STATEMENT_FILE_NAME.test(key.slice(folder.length + 1));
}
