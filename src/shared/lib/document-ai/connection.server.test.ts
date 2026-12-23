import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));

const { testDocumentAiConnection } = await import('./connection.server');
const { DOCUMENT_AI_MESSAGES } = await import('./errors');

const retrieve = vi.spyOn(Anthropic.Models.prototype, 'retrieve');
const list = vi.spyOn(Anthropic.Models.prototype, 'list');
const create = vi.spyOn(Anthropic.Messages.prototype, 'create');
const xaiRetrieve = vi.spyOn(OpenAI.Models.prototype, 'retrieve');
const SECRET = 'sk-secreta-123';
const claude = { provider: 'anthropic' as const, model: 'claude-opus-5-5', apiKey: SECRET };
const minimax = { provider: 'minimax' as const, model: 'MiniMax-M4', apiKey: SECRET };
const deepseek = { provider: 'deepseek' as const, model: 'deepseek-flash', apiKey: SECRET };
const xai = { provider: 'xai' as const, model: 'grok-4.7', apiKey: SECRET };
const xaiHttpError = (status: number) => OpenAI.APIError.generate(status, { message: 'x' }, 'x', new Headers());
const httpError = (status: number) => Anthropic.APIError.generate(status, { type: 'error' }, 'x', new Headers());

afterEach(() => {
  retrieve.mockReset();
  list.mockReset();
  create.mockReset();
  xaiRetrieve.mockReset();
  Object.values(log).forEach((fn) => fn.mockReset());
});

describe('testDocumentAiConnection', () => {
  it('Claude: consulta el modelo elegido (sin costo) y responde ok', async () => {
    retrieve.mockResolvedValue({} as never);
    await expect(testDocumentAiConnection(claude)).resolves.toEqual({ ok: true });
    expect(retrieve.mock.calls[0][0]).toBe('claude-opus-5-5');
    expect(list).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('Claude: 404 dice que la cuenta no tiene acceso al modelo', async () => {
    retrieve.mockRejectedValue(httpError(404));
    await expect(testDocumentAiConnection(claude)).resolves.toEqual({
      ok: false,
      error: 'Tu cuenta no tiene acceso al modelo elegido.',
    });
  });

  it('Claude: 401 y 403 dicen que la clave no es válida', async () => {
    for (const status of [401, 403]) {
      retrieve.mockRejectedValueOnce(httpError(status));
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

  it('DeepSeek: pide un solo token', async () => {
    create.mockResolvedValue({} as never);
    await expect(testDocumentAiConnection(deepseek)).resolves.toEqual({ ok: true });
    expect(create.mock.calls[0][0]).toMatchObject({
      model: 'deepseek-flash',
      max_tokens: 1,
      thinking: { type: 'disabled' },
    });
  });

  it('DeepSeek y MiniMax: 402 (sin saldo) da el mensaje de la cuenta', async () => {
    for (const config of [deepseek, minimax]) {
      create.mockRejectedValueOnce(httpError(402));
      await expect(testDocumentAiConnection(config)).resolves.toEqual({
        ok: false,
        error: DOCUMENT_AI_MESSAGES.ACCOUNT_LIMIT,
      });
    }
  });

  it('DeepSeek: 401 dice que la clave no es válida', async () => {
    create.mockRejectedValue(httpError(401));
    await expect(testDocumentAiConnection(deepseek)).resolves.toEqual({ ok: false, error: 'La clave no es válida.' });
  });

  it('Grok: consulta el modelo elegido (sin costo) y responde ok', async () => {
    xaiRetrieve.mockResolvedValue({} as never);
    await expect(testDocumentAiConnection(xai)).resolves.toEqual({ ok: true });
    expect(xaiRetrieve.mock.calls[0][0]).toBe('grok-4.7');
    expect(create).not.toHaveBeenCalled();
  });

  it('Grok: 401 y 403 dicen que la clave no es válida', async () => {
    for (const status of [401, 403]) {
      xaiRetrieve.mockRejectedValueOnce(xaiHttpError(status));
      await expect(testDocumentAiConnection(xai)).resolves.toEqual({ ok: false, error: 'La clave no es válida.' });
    }
  });

  it('Grok: 404 dice que la cuenta no tiene acceso al modelo', async () => {
    xaiRetrieve.mockRejectedValue(xaiHttpError(404));
    await expect(testDocumentAiConnection(xai)).resolves.toEqual({
      ok: false,
      error: 'Tu cuenta no tiene acceso al modelo elegido.',
    });
  });

  it('un error de red da el mensaje de proveedor y no registra la clave', async () => {
    retrieve.mockRejectedValue(new Error('fetch failed ' + SECRET));
    await expect(testDocumentAiConnection(claude)).resolves.toEqual({
      ok: false,
      error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR,
    });
    expect(JSON.stringify(Object.values(log).flatMap((fn) => fn.mock.calls))).not.toContain(SECRET);
  });
});
