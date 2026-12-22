import 'server-only';

import { getDocumentAiConfig } from './config.server';
import { DocumentAiError } from './errors';
import { extractStructured } from './extract.server';
import { INVOICE_INSTRUCTIONS } from './invoice-prompt';
import { fillMissingRawInvoiceFields, rawInvoiceSchema } from './invoice-schema';
import { normalizeInvoice, type ReadInvoice } from './normalize';
import { prepareFile } from './prepare-file.server';
import type { DocumentAiAlternative } from './types';

/** Alcanza para el razonamiento adaptativo y la respuesta de una factura de varias páginas. */
const MAX_TOKENS = 32_000;

/**
 * Lee una factura de compra con el proveedor configurado. `alternative` usa otro modelo de Claude:
 * pasarlo solo con autorización expresa del usuario. Lanza DocumentAiError.
 */
export async function readInvoice(
  file: Buffer,
  alternative?: DocumentAiAlternative
): Promise<ReadInvoice> {
  const config = getDocumentAiConfig(alternative);
  if (!config) throw new DocumentAiError('NOT_CONFIGURED');

  const raw = await extractStructured({
    config,
    input: await prepareFile(file, config.provider),
    schema: rawInvoiceSchema,
    instructions: INVOICE_INSTRUCTIONS,
    maxTokens: MAX_TOKENS,
    fillMissing: fillMissingRawInvoiceFields,
  });
  const invoice = normalizeInvoice(raw);

  const hasIssuer = invoice.issuer.name !== null || invoice.issuer.taxId !== null;
  if (invoice.number === null && !hasIssuer && invoice.total === null) {
    throw new DocumentAiError('NOT_READABLE'); // no es una factura
  }
  return invoice;
}
