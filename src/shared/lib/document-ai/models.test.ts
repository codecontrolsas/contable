import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DOCUMENT_AI_MODEL,
  DOCUMENT_AI_MODELS,
  DOCUMENT_AI_PROVIDERS,
  DOCUMENT_AI_PROVIDER_LABELS,
  isModelOfProvider,
  modelReadsImages,
} from './models';

describe('models', () => {
  it('el modelo por defecto de cada proveedor está en su lista', () => {
    for (const provider of DOCUMENT_AI_PROVIDERS) {
      expect(isModelOfProvider(provider, DEFAULT_DOCUMENT_AI_MODEL[provider])).toBe(true);
    }
    expect(DOCUMENT_AI_MODELS.anthropic.map((m) => m.id)).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
  });

  it('un modelo de otro proveedor o desconocido no es válido', () => {
    expect(isModelOfProvider('anthropic', 'MiniMax-M4')).toBe(false);
    expect(isModelOfProvider('minimax', 'claude-opus-5-5')).toBe(false);
    expect(isModelOfProvider('anthropic', 'claude-opus-4-8')).toBe(false);
  });

  it('lista los cuatro proveedores, cada uno con etiqueta y modelos', () => {
    expect(DOCUMENT_AI_PROVIDERS).toEqual(['anthropic', 'minimax', 'xai', 'deepseek']);
    for (const provider of DOCUMENT_AI_PROVIDERS) {
      expect(DOCUMENT_AI_PROVIDER_LABELS[provider]).toBeTruthy();
      expect(DOCUMENT_AI_MODELS[provider].length).toBeGreaterThan(0);
    }
    expect(DOCUMENT_AI_MODELS.xai.map((m) => m.id)).toEqual(['grok-4.7', 'grok-4.3']);
    expect(DOCUMENT_AI_MODELS.deepseek.map((m) => m.id)).toEqual(['deepseek-flash', 'deepseek-v4-pro']);
  });

  it('solo deepseek-v4-pro no lee fotos', () => {
    expect(modelReadsImages('deepseek', 'deepseek-v4-pro')).toBe(false);
    expect(modelReadsImages('deepseek', 'deepseek-flash')).toBe(true);
    expect(modelReadsImages('xai', 'grok-4.7')).toBe(true);
    expect(modelReadsImages('anthropic', 'claude-opus-5-5')).toBe(true);
    expect(modelReadsImages('minimax', 'MiniMax-M4')).toBe(true);
  });
});
