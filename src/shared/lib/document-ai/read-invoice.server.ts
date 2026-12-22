import 'server-only';

import { DocumentAiError } from './errors';
import { extractStructured } from './extract.server';
import { INVOICE_INSTRUCTIONS } from './invoice-prompt';
import { fillMissingRawInvoiceFields, rawInvoiceSchema } from './invoice-schema';
import { normalizeInvoice, type ReadInvoice } from './normalize';
import { prepareFile } from './prepare-file.server';
import type { DocumentAiConfig } from './types';

/** Alcanza para el razonamiento adaptativo y la respuesta de una factura de varias páginas. */
const MAX_TOKENS = 32_000;

/**
 * Lee una factura de compra con la configuración ya resuelta de la empresa (si se usa una
 * alternativa, que haya sido autorizada por el usuario). Lanza DocumentAiError.
 */
export async function readInvoice(file: Buffer, config: DocumentAiConfig): Promise<ReadInvoice> {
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
