import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));

const { testDocumentAiConnection } = await import('./connection.server');
const { DOCUMENT_AI_MESSAGES } = await import('./errors');

const list = vi.spyOn(Anthropic.Models.prototype, 'list');
const create = vi.spyOn(Anthropic.Messages.prototype, 'create');
const SECRET = 'sk-secreta-123';
const claude = { provider: 'anthropic' as const, model: 'claude-opus-5-5', apiKey: SECRET };
const minimax = { provider: 'minimax' as const, model: 'MiniMax-M4', apiKey: SECRET };
const httpError = (status: number) => Anthropic.APIError.generate(status, { type: 'error' }, 'x', new Headers());

afterEach(() => {
  list.mockReset();
  create.mockReset();
  Object.values(log).forEach((fn) => fn.mockReset());
});

describe('testDocumentAiConnection', () => {
  it('Claude: lista un modelo (sin costo) y responde ok', async () => {
    list.mockResolvedValue({} as never);
    await expect(testDocumentAiConnection(claude)).resolves.toEqual({ ok: true });
    expect(list.mock.calls[0][0]).toMatchObject({ limit: 1 });
    expect(create).not.toHaveBeenCalled();
  });

  it('Claude: 401 y 403 dicen que la clave no es válida', async () => {
    for (const status of [401, 403]) {
      list.mockRejectedValueOnce(httpError(status));
      await expect(testDocumentAiConnection(claude)).resolves.toEqual({ ok: false, error: 'La clave no es válida.' });
    }
  });

  it('MiniMax: pide un solo token', async () => {
    create.mockResolvedValue({} as never);
    await expect(testDocumentAiConnection(minimax)).resolves.toEqual({ ok: true });
    expect(create.mock.calls[0][0]).toMatchObject({ model: 'MiniMax-M4', max_tokens: 1 });
    expect(list).not.toHaveBeenCalled();
  });

  it('MiniMax: 401 dice que la clave no es válida', async () => {
    create.mockRejectedValue(httpError(401));
    await expect(testDocumentAiConnection(minimax)).resolves.toEqual({ ok: false, error: 'La clave no es válida.' });
  });

  it('un error de red da el mensaje de proveedor y no registra la clave', async () => {
    list.mockRejectedValue(new Error('fetch failed ' + SECRET));
    await expect(testDocumentAiConnection(claude)).resolves.toEqual({
      ok: false,
      error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR,
    });
    expect(JSON.stringify(Object.values(log).flatMap((fn) => fn.mock.calls))).not.toContain(SECRET);
  });
});
