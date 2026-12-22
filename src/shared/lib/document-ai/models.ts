import type { DocumentAiProviderName } from './types';

/** Sin dependencias de servidor: lo importa también el formulario del cliente. */
export const DOCUMENT_AI_MODELS: Record<DocumentAiProviderName, readonly { id: string; label: string }[]> = {
  anthropic: [
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (recomendado)' },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
  ],
  minimax: [{ id: 'MiniMax-M4', label: 'MiniMax-M4' }],
};

export const DEFAULT_DOCUMENT_AI_MODEL: Record<DocumentAiProviderName, string> = {
  anthropic: 'claude-opus-5-5',
  minimax: 'MiniMax-M4',
};

export const DOCUMENT_AI_PROVIDER_LABELS: Record<DocumentAiProviderName, string> = {
  anthropic: 'Claude',
  minimax: 'MiniMax',
};

export function isModelOfProvider(provider: DocumentAiProviderName, model: string): boolean {
  return DOCUMENT_AI_MODELS[provider].some((option) => option.id === model);
}
