import 'server-only';

import { extractStructured } from './extract.server';
import { normalizeStatementPage } from './normalize-statement';
import { prepareStatementPage } from './prepare-statement-page.server';
import { buildStatementInstructions, buildStatementPageRequest } from './statement-prompt';
import {
  fillMissingRawStatementFields,
  rawStatementPageSchema,
  type ReadStatementPage,
} from './statement-schema';
import type { DocumentAiConfig } from './types';

/** Alcanza para el razonamiento adaptativo y los renglones de una hoja. */
const MAX_TOKENS = 32_000;

/**
 * Lee una hoja del resumen (`index` desde 0) con la configuración ya resuelta de la empresa. Una
 * hoja sin renglones es válida. Lanza DocumentAiError.
 */
export async function readStatementPage(
  file: Buffer,
  page: { index: number; total: number },
  config: DocumentAiConfig
): Promise<ReadStatementPage> {
  const raw = await extractStructured({
    config,
    input: await prepareStatementPage(file, config.provider, page.index),
    schema: rawStatementPageSchema,
    instructions: buildStatementInstructions(),
    requestText: buildStatementPageRequest(page.index + 1, page.total),
    maxTokens: MAX_TOKENS,
    fillMissing: fillMissingRawStatementFields,
    // Las hojas del mismo archivo se leen una tras otra: el documento se reutiliza de la caché.
    cacheDocument: true,
  });
  return normalizeStatementPage(raw, page.index + 1);
}
