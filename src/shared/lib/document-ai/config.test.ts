import { describe, expect, it } from 'vitest';
import { resolveDocumentAiConfig, type StoredDocumentAiSettings } from './config';

const settings = (over: Partial<StoredDocumentAiSettings> = {}): StoredDocumentAiSettings => ({
  provider: 'anthropic',
  model: 'claude-opus-5-5',
  anthropicKey: 'k',
  minimaxKey: null,
  ...over,
});

describe('resolveDocumentAiConfig', () => {
  it('sin configuración guardada no está disponible', () => {
    expect(resolveDocumentAiConfig(null)).toBeNull();
    expect(resolveDocumentAiConfig(null, 'anthropic')).toBeNull();
  });

  it('por defecto usa Claude con el modelo guardado', () => {
    expect(resolveDocumentAiConfig(settings())).toEqual({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'k' });
    expect(resolveDocumentAiConfig(settings({ model: 'claude-haiku-5-5' }))?.model).toBe('claude-haiku-5-5');
  });

  it('sin clave del proveedor activo no está disponible, pero las alternativas usan la de Claude', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', minimaxKey: null });
    expect(resolveDocumentAiConfig(s)).toBeNull();
    expect(resolveDocumentAiConfig(s, 'anthropic')).toEqual({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'k' });
    expect(resolveDocumentAiConfig(s, 'anthropic-backup')).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-4-8',
      apiKey: 'k',
    });
  });

  it('MiniMax con su clave y modelo', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', minimaxKey: 'mk' });
    expect(resolveDocumentAiConfig(s)).toEqual({ provider: 'minimax', model: 'MiniMax-M4', apiKey: 'mk' });
  });

  it('el modelo elegido no aplica a las alternativas', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', minimaxKey: 'mk' });
    expect(resolveDocumentAiConfig(s, 'anthropic')?.model).toBe('claude-opus-5-5');
    expect(resolveDocumentAiConfig(s, 'anthropic-backup')?.model).toBe('claude-opus-4-8');
  });

  it('alternativas sin clave de Claude no están disponibles', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', anthropicKey: null, minimaxKey: 'mk' });
    expect(resolveDocumentAiConfig(s, 'anthropic')).toBeNull();
    expect(resolveDocumentAiConfig(s, 'anthropic-backup')).toBeNull();
  });

  it('un modelo que no es del proveedor se reemplaza por el por defecto', () => {
    expect(resolveDocumentAiConfig(settings({ model: 'MiniMax-M4' }))?.model).toBe('claude-opus-5-5');
    expect(resolveDocumentAiConfig(settings({ provider: 'minimax', model: 'viejo', minimaxKey: 'm' }))?.model).toBe('MiniMax-M4');
  });
});
