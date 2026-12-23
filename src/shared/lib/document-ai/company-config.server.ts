import 'server-only';

import { decryptCredential } from '@/shared/lib/crypto/credentials.server';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';

import { resolveDocumentAiConfig, type StoredDocumentAiSettings } from './config';
import { DOCUMENT_AI_PROVIDERS } from './models';
import type { DocumentAiAlternative, DocumentAiConfig, DocumentAiProviderName } from './types';

/** Columnas de la tabla donde se guarda la clave cifrada de cada proveedor y sus últimos 4 caracteres. */
export const DOCUMENT_AI_KEY_COLUMNS = {
  anthropic: { key: 'anthropicKey', last4: 'anthropicKeyLast4' },
  minimax: { key: 'minimaxKey', last4: 'minimaxKeyLast4' },
  xai: { key: 'xaiKey', last4: 'xaiKeyLast4' },
  deepseek: { key: 'deepseekKey', last4: 'deepseekKeyLast4' },
} as const satisfies Record<DocumentAiProviderName, { key: string; last4: string }>;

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
  keyLast4: Record<DocumentAiProviderName, string | null>;
  /** Hay una clave guardada (aunque no se pueda descifrar) */
  keyStored: Record<DocumentAiProviderName, boolean>;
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
      xaiKey: true,
      xaiKeyLast4: true,
      deepseekKey: true,
      deepseekKeyLast4: true,
    },
  });
  if (!row) return null;

  const keys = {} as Record<DocumentAiProviderName, string | null>;
  const keyLast4 = {} as Record<DocumentAiProviderName, string | null>;
  const keyStored = {} as Record<DocumentAiProviderName, boolean>;
  for (const provider of DOCUMENT_AI_PROVIDERS) {
    const columns = DOCUMENT_AI_KEY_COLUMNS[provider];
    const stored = row[columns.key];
    keys[provider] = decrypt ? decryptKey(companyId, provider, stored) : null;
    keyLast4[provider] = stored ? (row[columns.last4] ?? null) : null;
    keyStored[provider] = Boolean(stored);
  }
  return { settings: { provider: row.provider, model: row.model, keys }, keyLast4, keyStored };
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
