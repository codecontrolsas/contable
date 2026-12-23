import { DEFAULT_DOCUMENT_AI_MODEL, isModelOfProvider } from './models';
import type { DocumentAiAlternative, DocumentAiConfig, DocumentAiProviderName } from './types';

const BACKUP_ANTHROPIC_MODEL = 'claude-opus-4-8';

/** Configuración guardada de la empresa, con las claves ya descifradas. */
export interface StoredDocumentAiSettings {
  provider: DocumentAiProviderName;
  model: string;
  keys: Record<DocumentAiProviderName, string | null>;
}

function build(
  provider: DocumentAiProviderName,
  model: string,
  apiKey: string | null
): DocumentAiConfig | null {
  return apiKey ? { provider, model, apiKey } : null;
}

/**
 * Configuración del lector de documentos de una empresa. Sin `alternative` devuelve el proveedor activo
 * con su modelo (el por defecto si el guardado no es de ese proveedor); `null` si falta su clave.
 * Con `alternative` devuelve Claude (modelo por defecto o de respaldo): usarlo solo con autorización
 * expresa del usuario. El modelo elegido no aplica a las alternativas.
 */
export function resolveDocumentAiConfig(
  settings: StoredDocumentAiSettings | null,
  alternative?: DocumentAiAlternative
): DocumentAiConfig | null {
  if (!settings) return null;
  if (alternative === 'anthropic') {
    return build('anthropic', DEFAULT_DOCUMENT_AI_MODEL.anthropic, settings.keys.anthropic);
  }
  if (alternative === 'anthropic-backup') {
    return build('anthropic', BACKUP_ANTHROPIC_MODEL, settings.keys.anthropic);
  }

  const { provider } = settings;
  const model = isModelOfProvider(provider, settings.model)
    ? settings.model
    : DEFAULT_DOCUMENT_AI_MODEL[provider];
  return build(provider, model, settings.keys[provider]);
}
