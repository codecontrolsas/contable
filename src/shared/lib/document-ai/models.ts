import type { DocumentAiProviderName } from './types';

/** Sin dependencias de servidor: lo importa también el formulario del cliente. */
export const DOCUMENT_AI_MODELS: Record<DocumentAiProviderName, readonly { id: string; label: string }[]> = {
  anthropic: [
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (recomendado)' },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
  ],
  minimax: [{ id: 'MiniMax-M4', label: 'MiniMax-M4' }],
  xai: [
    { id: 'grok-4.7', label: 'Grok 4.7 (recomendado)' },
    { id: 'grok-4.3', label: 'Grok 4.3 (más económico)' },
  ],
  deepseek: [
    { id: 'deepseek-flash', label: 'DeepSeek Flash (recomendado)' },
    { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro (no lee fotos)' },
  ],
};

export const DEFAULT_DOCUMENT_AI_MODEL: Record<DocumentAiProviderName, string> = {
  anthropic: 'claude-opus-5-5',
  minimax: 'MiniMax-M4',
  xai: 'grok-4.7',
  deepseek: 'deepseek-flash',
};

export const DOCUMENT_AI_PROVIDER_LABELS: Record<DocumentAiProviderName, string> = {
  anthropic: 'Claude',
  minimax: 'MiniMax',
  xai: 'Grok (xAI)',
  deepseek: 'DeepSeek',
};

/**
 * Orden en que se muestran los proveedores. Sale de las etiquetas (un Record exhaustivo): agregar un proveedor
 * al enum sin etiqueta no compila, y esta lista no puede quedar desalineada.
 */
export const DOCUMENT_AI_PROVIDERS = Object.keys(DOCUMENT_AI_PROVIDER_LABELS) as readonly DocumentAiProviderName[];

export function isModelOfProvider(provider: DocumentAiProviderName, model: string): boolean {
  return DOCUMENT_AI_MODELS[provider].some((option) => option.id === model);
}

/** Modelos que no aceptan imágenes (la API las reemplaza por un aviso): solo se les manda texto. */
const MODELS_WITHOUT_IMAGES: ReadonlySet<string> = new Set(['deepseek/deepseek-v4-pro']);

export function modelReadsImages(provider: DocumentAiProviderName, model: string): boolean {
  return !MODELS_WITHOUT_IMAGES.has(`${provider}/${model}`);
}
