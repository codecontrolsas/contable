import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { getDocumentAiConfig } = await import('./config.server');

afterEach(() => vi.unstubAllEnvs());

describe('getDocumentAiConfig', () => {
  it('sin clave del proveedor elegido no está disponible', () => {
    vi.stubEnv('DOCUMENT_AI_PROVIDER', 'minimax');
    vi.stubEnv('MINIMAX_API_KEY', '');
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    expect(getDocumentAiConfig()).toBeNull();
    expect(getDocumentAiConfig('anthropic')).toMatchObject({ provider: 'anthropic', model: 'claude-opus-5-5' });
    expect(getDocumentAiConfig('anthropic-backup')).toMatchObject({
      provider: 'anthropic',
      model: 'claude-opus-4-8',
    });
  });

  it('por defecto usa Claude con claude-opus-5-5', () => {
    vi.stubEnv('DOCUMENT_AI_PROVIDER', '');
    vi.stubEnv('DOCUMENT_AI_MODEL', '');
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    expect(getDocumentAiConfig()).toEqual({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'k' });
  });

  it('MiniMax usa su modelo por defecto y DOCUMENT_AI_MODEL lo reemplaza', () => {
    vi.stubEnv('DOCUMENT_AI_PROVIDER', 'minimax');
    vi.stubEnv('MINIMAX_API_KEY', 'mk');
    vi.stubEnv('DOCUMENT_AI_MODEL', '');
    expect(getDocumentAiConfig()).toEqual({ provider: 'minimax', model: 'MiniMax-M4', apiKey: 'mk' });
    vi.stubEnv('DOCUMENT_AI_MODEL', 'MiniMax-X');
    expect(getDocumentAiConfig()).toMatchObject({ model: 'MiniMax-X' });
  });

  it('DOCUMENT_AI_MODEL no aplica a las alternativas', () => {
    vi.stubEnv('DOCUMENT_AI_PROVIDER', 'minimax');
    vi.stubEnv('DOCUMENT_AI_MODEL', 'MiniMax-X');
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    expect(getDocumentAiConfig('anthropic')?.model).toBe('claude-opus-5-5');
    expect(getDocumentAiConfig('anthropic-backup')?.model).toBe('claude-opus-4-8');
  });

  it('una clave en blanco o un proveedor desconocido no están disponibles', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '   ');
    vi.stubEnv('DOCUMENT_AI_PROVIDER', '');
    expect(getDocumentAiConfig()).toBeNull();
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    vi.stubEnv('DOCUMENT_AI_PROVIDER', 'otro');
    expect(getDocumentAiConfig()).toBeNull();
  });
});
