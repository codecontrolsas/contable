import { describe, expect, it } from 'vitest';
import { resolveDocumentAiConfig, type StoredDocumentAiSettings } from './config';

const keys = (over: Partial<StoredDocumentAiSettings['keys']>): StoredDocumentAiSettings['keys'] => ({
  anthropic: null,
  minimax: null,
  xai: null,
  deepseek: null,
  ...over,
});

const settings = (over: Partial<StoredDocumentAiSettings> = {}): StoredDocumentAiSettings => ({
  provider: 'anthropic',
  model: 'claude-opus-5-5',
  keys: { anthropic: 'k', minimax: null, xai: null, deepseek: null },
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
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', keys: keys({ anthropic: 'k' }) });
    expect(resolveDocumentAiConfig(s)).toBeNull();
    expect(resolveDocumentAiConfig(s, 'anthropic')).toEqual({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'k' });
    expect(resolveDocumentAiConfig(s, 'anthropic-backup')).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-4-8',
      apiKey: 'k',
    });
  });

  it('MiniMax con su clave y modelo', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', keys: keys({ anthropic: 'k', minimax: 'mk' }) });
    expect(resolveDocumentAiConfig(s)).toEqual({ provider: 'minimax', model: 'MiniMax-M4', apiKey: 'mk' });
  });

  it('el modelo elegido no aplica a las alternativas', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', keys: keys({ anthropic: 'k', minimax: 'mk' }) });
    expect(resolveDocumentAiConfig(s, 'anthropic')?.model).toBe('claude-opus-5-5');
    expect(resolveDocumentAiConfig(s, 'anthropic-backup')?.model).toBe('claude-opus-4-8');
  });

  it('alternativas sin clave de Claude no están disponibles', () => {
    const s = settings({ provider: 'minimax', model: 'MiniMax-M4', keys: keys({ minimax: 'mk' }) });
    expect(resolveDocumentAiConfig(s, 'anthropic')).toBeNull();
    expect(resolveDocumentAiConfig(s, 'anthropic-backup')).toBeNull();
  });

  it('un modelo que no es del proveedor se reemplaza por el por defecto', () => {
    expect(resolveDocumentAiConfig(settings({ model: 'MiniMax-M4' }))?.model).toBe('claude-opus-5-5');
    expect(resolveDocumentAiConfig(settings({ provider: 'minimax', model: 'viejo', keys: keys({ anthropic: 'k', minimax: 'm' }) }))?.model).toBe('MiniMax-M4');
  });

  it.each([
    ['anthropic', 'claude-opus-5-5'],
    ['minimax', 'MiniMax-M4'],
    ['xai', 'grok-4.7'],
    ['deepseek', 'deepseek-flash'],
  ] as const)('resuelve la clave de %s', (provider, model) => {
    const s = settings({ provider, model, keys: { anthropic: 'ka', minimax: 'km', xai: 'kx', deepseek: 'kd' } });
    const expected = { anthropic: 'ka', minimax: 'km', xai: 'kx', deepseek: 'kd' }[provider];
    expect(resolveDocumentAiConfig(s)).toEqual({ provider, model, apiKey: expected });
    expect(resolveDocumentAiConfig(settings({ provider, model, keys: keys({}) }))).toBeNull();
  });

  it('un modelo inválido de Grok o DeepSeek se reemplaza por el por defecto del proveedor', () => {
    const all = keys({ xai: 'kx', deepseek: 'kd' });
    expect(resolveDocumentAiConfig(settings({ provider: 'xai', model: 'claude-opus-5-5', keys: all }))?.model).toBe('grok-4.7');
    expect(resolveDocumentAiConfig(settings({ provider: 'deepseek', model: 'grok-4.7', keys: all }))?.model).toBe('deepseek-flash');
    expect(resolveDocumentAiConfig(settings({ provider: 'deepseek', model: 'deepseek-v4-pro', keys: all }))?.model).toBe('deepseek-v4-pro');
  });
});
