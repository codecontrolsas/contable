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

export interface DocumentAiSettingsWithMeta {
  settings: StoredDocumentAiSettings;
  anthropicKeyLast4: string | null;
  minimaxKeyLast4: string | null;
  /** Hay una clave guardada (aunque no se pueda descifrar) */
  anthropicKeyStored: boolean;
  minimaxKeyStored: boolean;
}

/**
 * Una sola lectura de la fila: ajustes con las claves descifradas, últimos 4 y si hay clave guardada.
 * Con `decrypt: false` no descifra (las claves quedan en null): sirve cuando el servidor no puede descifrar.
 * Solo para el servidor.
 */
export async function loadDocumentAiSettingsWithMeta(
  companyId: string,
  options: { decrypt?: boolean } = {}
): Promise<DocumentAiSettingsWithMeta | null> {
  const decrypt = options.decrypt ?? true;
  const row = await prisma.companyDocumentAiSettings.findUnique({
    where: { companyId },
    select: {
      provider: true,
      model: true,
      anthropicKey: true,
      anthropicKeyLast4: true,
      minimaxKey: true,
      minimaxKeyLast4: true,
    },
  });
  if (!row) return null;
  return {
    settings: {
      provider: row.provider,
      model: row.model,
      anthropicKey: decrypt ? decryptKey(companyId, 'anthropic', row.anthropicKey) : null,
      minimaxKey: decrypt ? decryptKey(companyId, 'minimax', row.minimaxKey) : null,
    },
    anthropicKeyLast4: row.anthropicKey ? (row.anthropicKeyLast4 ?? null) : null,
    minimaxKeyLast4: row.minimaxKey ? (row.minimaxKeyLast4 ?? null) : null,
    anthropicKeyStored: Boolean(row.anthropicKey),
    minimaxKeyStored: Boolean(row.minimaxKey),
  };
}

/** Configuración de IA guardada de la empresa, con las claves descifradas. Solo para el servidor. */
export async function loadDocumentAiSettings(companyId: string): Promise<StoredDocumentAiSettings | null> {
  return (await loadDocumentAiSettingsWithMeta(companyId))?.settings ?? null;
}

export async function getCompanyDocumentAiConfig(
  companyId: string,
  alternative?: DocumentAiAlternative
): Promise<DocumentAiConfig | null> {
  return resolveDocumentAiConfig(await loadDocumentAiSettings(companyId), alternative);
}
