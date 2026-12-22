import 'server-only';

import { decryptCredential } from '@/shared/lib/crypto/credentials.server';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';

import { resolveDocumentAiConfig, type StoredDocumentAiSettings } from './config';
import type { DocumentAiAlternative, DocumentAiConfig, DocumentAiProviderName } from './types';

/** Una clave que no se puede descifrar (cambió la clave maestra) queda en null: se trata como sin cargar. */
function decryptKey(companyId: string, provider: DocumentAiProviderName, stored: Uint8Array | null): string | null {
  if (!stored) return null;
  try {
    return decryptCredential(Buffer.from(stored)).toString('utf8');
  } catch {
    // Sin el error: no hay nada útil que no sea la clave o su cifrado.
    logger.warn('No se pudo descifrar la clave de IA guardada', { data: { companyId, provider } });
    return null;
  }
}

/** Configuración de IA guardada de la empresa, con las claves descifradas. Solo para el servidor. */
export async function loadDocumentAiSettings(companyId: string): Promise<StoredDocumentAiSettings | null> {
  const row = await prisma.companyDocumentAiSettings.findUnique({
    where: { companyId },
    select: { provider: true, model: true, anthropicKey: true, minimaxKey: true },
  });
  if (!row) return null;
  return {
    provider: row.provider,
    model: row.model,
    anthropicKey: decryptKey(companyId, 'anthropic', row.anthropicKey),
    minimaxKey: decryptKey(companyId, 'minimax', row.minimaxKey),
  };
}

export async function getCompanyDocumentAiConfig(
  companyId: string,
  alternative?: DocumentAiAlternative
): Promise<DocumentAiConfig | null> {
  return resolveDocumentAiConfig(await loadDocumentAiSettings(companyId), alternative);
}
