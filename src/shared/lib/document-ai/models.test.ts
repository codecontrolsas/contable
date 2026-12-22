import { describe, expect, it } from 'vitest';
import { DEFAULT_DOCUMENT_AI_MODEL, DOCUMENT_AI_MODELS, isModelOfProvider } from './models';

describe('models', () => {
  it('el modelo por defecto de cada proveedor está en su lista', () => {
    for (const provider of ['anthropic', 'minimax'] as const) {
      expect(isModelOfProvider(provider, DEFAULT_DOCUMENT_AI_MODEL[provider])).toBe(true);
    }
    expect(DOCUMENT_AI_MODELS.anthropic.map((m) => m.id)).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
  });

  it('un modelo de otro proveedor o desconocido no es válido', () => {
    expect(isModelOfProvider('anthropic', 'MiniMax-M4')).toBe(false);
    expect(isModelOfProvider('minimax', 'claude-opus-5-5')).toBe(false);
    expect(isModelOfProvider('anthropic', 'claude-opus-4-8')).toBe(false);
  });
});
