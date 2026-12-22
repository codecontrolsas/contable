import 'server-only';

import type { DocumentAiAlternative, DocumentAiConfig, DocumentAiProviderName } from './types';

const DEFAULT_MODELS: Record<DocumentAiProviderName, string> = {
  anthropic: 'claude-opus-5-5',
  minimax: 'MiniMax-M4',
};
const BACKUP_ANTHROPIC_MODEL = 'claude-opus-4-8';

const API_KEY_VARS: Record<DocumentAiProviderName, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  minimax: 'MINIMAX_API_KEY',
};

function readEnv(name: string): string {
  return process.env[name]?.trim() ?? '';
}

function configuredProvider(): DocumentAiProviderName | null {
  const raw = readEnv('DOCUMENT_AI_PROVIDER').toLowerCase();
  if (raw === '') return 'anthropic';
  return raw === 'anthropic' || raw === 'minimax' ? raw : null;
}

function build(provider: DocumentAiProviderName, model: string): DocumentAiConfig | null {
  const apiKey = readEnv(API_KEY_VARS[provider]);
  return apiKey ? { provider, model, apiKey } : null;
}

/**
 * Configuración del lector de documentos. Sin argumento devuelve el proveedor configurado
 * (DOCUMENT_AI_PROVIDER, por defecto anthropic); `null` si falta su clave o el proveedor es desconocido.
 * Con `alternative` devuelve Claude (modelo por defecto o de respaldo): usarlo solo con autorización
 * expresa del usuario. DOCUMENT_AI_MODEL aplica únicamente al proveedor configurado.
 */
export function getDocumentAiConfig(alternative?: DocumentAiAlternative): DocumentAiConfig | null {
  if (alternative === 'anthropic') return build('anthropic', DEFAULT_MODELS.anthropic);
  if (alternative === 'anthropic-backup') return build('anthropic', BACKUP_ANTHROPIC_MODEL);

  const provider = configuredProvider();
  if (!provider) return null;
  return build(provider, readEnv('DOCUMENT_AI_MODEL') || DEFAULT_MODELS[provider]);
}
