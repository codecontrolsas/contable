import Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validRaw } from './__fixtures__/raw-invoice';
import { rawInvoiceSchema } from './invoice-schema';

vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));

const { extractStructured } = await import('./extract.server');

const SECRET = 'CONTENIDO-PRIVADO';
const base = { schema: rawInvoiceSchema, instructions: 'Leé la factura', maxTokens: 16000 };
const claudeArgs = {
  ...base,
  config: { provider: 'anthropic' as const, model: 'claude-opus-5-5', apiKey: 'clave-claude' },
  input: { kind: 'pdf' as const, base64: 'JVBERi0=' },
};
const minimaxArgs = {
  ...base,
  config: { provider: 'minimax' as const, model: 'MiniMax-M4', apiKey: 'clave-minimax' },
  input: { kind: 'text' as const, text: SECRET },
};
const deepseekArgs = {
  ...base,
  config: { provider: 'deepseek' as const, model: 'deepseek-flash', apiKey: 'clave-deepseek' },
  input: { kind: 'text' as const, text: SECRET },
};
const usage = { input_tokens: 10, output_tokens: 20 };
const claudeReply = (text: string, stop_reason = 'end_turn') => ({
  type: 'message',
  content: [{ type: 'text', text }],
  stop_reason,
  usage,
});
const toolReply = (input: unknown, stop_reason = 'tool_use') => ({
  type: 'message',
  content: [
    { type: 'text', text: 'Listo' },
    { type: 'tool_use', id: 't1', name: 'entregar_datos', input },
  ],
  stop_reason,
  usage,
});

// SDK real con la red simulada: así se prueba también lo que el SDK hace con cada respuesta.
const fetchMock = vi.fn<typeof fetch>();
const reply = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'x-should-retry': 'false' },
    })
  );
const apiError = (status: number, type: string, message = SECRET, details?: object) =>
  reply({ type: 'error', error: { type, message, ...(details && { details }) } }, status);
const firstRequest = () => {
  const [url, init] = fetchMock.mock.calls[0];
  return {
    url: String(url),
    headers: new Headers(init?.headers),
    body: JSON.parse(String(init?.body)),
  };
};

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('ANTHROPIC_BASE_URL', '');
  vi.stubEnv('ANTHROPIC_API_KEY', 'clave-del-entorno');
  vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'token-del-entorno');
});
afterEach(() => {
  fetchMock.mockReset();
  Object.values(log).forEach((fn) => fn.mockReset());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('extractStructured con Claude', () => {
  it('pide salida estructurada y devuelve los datos validados', async () => {
    reply(claudeReply(JSON.stringify(validRaw)));
    await expect(extractStructured(claudeArgs)).resolves.toEqual(validRaw);

    const { url, headers, body } = firstRequest();
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    // El SDK manda tanto apiKey como authToken en Authorization.
    expect(headers.get('authorization')).toBe('Bearer clave-claude');
    expect(body).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
      system: 'Leé la factura',
    });
    expect(body.messages[0].content[0]).toEqual({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' },
    });
    for (const key of ['fallbacks', 'temperature', 'tool_choice', 'tools']) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it('las imágenes van con su tipo', async () => {
    reply(claudeReply(JSON.stringify(validRaw)));
    const input = { kind: 'image' as const, mediaType: 'image/png' as const, base64: 'iVBO' };
    await extractStructured({ ...claudeArgs, input });
    expect(firstRequest().body.messages[0].content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'iVBO' },
    });
  });

  it('cacheDocument agrega cache_control al documento de Claude', async () => {
    reply(claudeReply(JSON.stringify(validRaw)));
    await extractStructured({ ...claudeArgs, cacheDocument: true });
    const content = firstRequest().body.messages[0].content;
    expect(content[0]).toEqual({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' },
      cache_control: { type: 'ephemeral' },
    });
    expect(content[1]).not.toHaveProperty('cache_control');
  });

  it('cacheDocument también marca las imágenes; sin la opción no hay cache_control', async () => {
    reply(claudeReply(JSON.stringify(validRaw)));
    const input = { kind: 'image' as const, mediaType: 'image/png' as const, base64: 'iVBO' };
    await extractStructured({ ...claudeArgs, input, cacheDocument: true });
    expect(firstRequest().body.messages[0].content[0]).toHaveProperty('cache_control', { type: 'ephemeral' });

    fetchMock.mockClear();
    reply(claudeReply(JSON.stringify(validRaw)));
    await extractStructured(claudeArgs);
    expect(JSON.stringify(firstRequest().body)).not.toContain('cache_control');
  });

  it('el pedido de la hoja va después del documento', async () => {
    reply(claudeReply(JSON.stringify(validRaw)));
    await extractStructured({ ...claudeArgs, cacheDocument: true, requestText: 'Hoja 2 de 4' });
    expect(firstRequest().body.messages[0].content).toEqual([
      {
        type: 'document',
        source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' },
        cache_control: { type: 'ephemeral' },
      },
      { type: 'text', text: 'Hoja 2 de 4' },
    ]);
  });

  it('MiniMax usa el mismo pedido', async () => {
    reply(toolReply(validRaw));
    await extractStructured({ ...minimaxArgs, requestText: 'Hoja 2 de 4' });
    const content = firstRequest().body.messages[0].content;
    expect(content[content.length - 1]).toEqual({ type: 'text', text: 'Hoja 2 de 4' });
  });

  it('MiniMax ignora cacheDocument', async () => {
    reply(toolReply(validRaw));
    await extractStructured({ ...minimaxArgs, cacheDocument: true });
    expect(JSON.stringify(firstRequest().body)).not.toContain('cache_control');
  });

  it('usa el tiempo máximo y los reintentos definidos, y respeta ANTHROPIC_BASE_URL', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'http://localhost:9999');
    const parse = vi
      .spyOn(Anthropic.Messages.prototype, 'parse')
      .mockResolvedValue({ stop_reason: 'end_turn', parsed_output: validRaw, usage } as never);
    await extractStructured(claudeArgs);
    const client = (parse.mock.contexts[0] as unknown as { _client: Anthropic })._client;
    expect(client.timeout).toBe(120_000);
    expect(client.maxRetries).toBe(1);
    expect(client.baseURL).toBe('http://localhost:9999');
  });

  it('en producción lee siempre con la API oficial, aunque haya ANTHROPIC_BASE_URL', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ANTHROPIC_BASE_URL', 'http://otro-servidor.test');
    const parse = vi
      .spyOn(Anthropic.Messages.prototype, 'parse')
      .mockResolvedValue({ stop_reason: 'end_turn', parsed_output: validRaw, usage } as never);
    await extractStructured(claudeArgs);
    const client = (parse.mock.contexts[0] as unknown as { _client: Anthropic })._client;
    expect(client.baseURL).toBe('https://api.anthropic.com');
  });

  it('una respuesta cortada por largo tiene su propio mensaje', async () => {
    reply(claudeReply('{"documentKind":"INV', 'max_tokens'));
    await expect(extractStructured(claudeArgs)).rejects.toMatchObject({
      code: 'TOO_LONG',
      message:
        'La factura es demasiado larga para leerla de una vez. Cargala a mano o probá con menos páginas.',
    });
  });

  it.each([
    ['refusal', 'REFUSED'],
    ['max_tokens', 'TOO_LONG'],
  ])(
    'Claude con stop_reason %s no devuelve datos ni prueba otro modelo',
    async (stop_reason, code) => {
      const parse = vi
        .spyOn(Anthropic.Messages.prototype, 'parse')
        .mockResolvedValue({ stop_reason, parsed_output: null, usage } as never);
      await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code });
      expect(parse).toHaveBeenCalledTimes(1);
      expect(parse.mock.calls[0][0]).not.toHaveProperty('fallbacks');
    }
  );

  // El parse del SDK lanza si el texto no es JSON, antes de que se pueda ver stop_reason.
  it.each([
    ['refusal', 'REFUSED', 'No puedo ayudar con esto'],
    ['refusal', 'REFUSED', JSON.stringify(validRaw)],
    ['max_tokens', 'TOO_LONG', '{"documentKind":"INV'],
    ['model_context_window_exceeded', 'TOO_LONG', '{'],
  ])('stop_reason %s con texto da %s sin reintentar', async (stop, code, text) => {
    reply(claudeReply(text, stop));
    await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reintenta una sola vez si la salida no valida', async () => {
    reply(claudeReply('{"basura":true}'));
    reply(claudeReply(JSON.stringify(validRaw)));
    await expect(extractStructured(claudeArgs)).resolves.toEqual(validRaw);

    fetchMock.mockClear();
    reply(claudeReply('no es json'));
    reply(claudeReply('no es json'));
    await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code: 'NOT_READABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('extractStructured con MiniMax', () => {
  it('manda la clave de MiniMax como Bearer y nunca la de Anthropic', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'http://localhost:9999');
    reply(toolReply(validRaw));
    await expect(extractStructured(minimaxArgs)).resolves.toEqual(validRaw);

    const { url, headers, body } = firstRequest();
    expect(url).toBe('https://api.minimax.io/anthropic/v1/messages');
    expect(headers.get('authorization')).toBe('Bearer clave-minimax');
    expect(headers.get('x-api-key')).toBeNull();
    expect(JSON.stringify([...headers.entries()])).not.toContain('del-entorno');
    expect(body).toMatchObject({ model: 'MiniMax-M4', tool_choice: { type: 'auto' } });
    expect(body.tools).toHaveLength(1);
    expect(body.tools[0]).toMatchObject({
      name: 'entregar_datos',
      input_schema: { type: 'object', additionalProperties: false },
    });
    expect(body.tools[0].input_schema.required).toContain('pointOfSale');
    expect(body.system).toContain('entregar_datos');
    expect(body.messages[0].content[0].text).toContain(SECRET);
    expect(body).not.toHaveProperty('output_config');
  });

  it.each(['X-Api-Key', 'x-api-key', 'Authorization', 'authorization'])(
    'ANTHROPIC_CUSTOM_HEADERS con %s no llega a MiniMax',
    async (name) => {
      vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', `${name}: clave-del-entorno`);
      reply(toolReply(validRaw));
      await extractStructured(minimaxArgs);
      const { headers } = firstRequest();
      expect(headers.get('authorization')).toBe('Bearer clave-minimax');
      expect(headers.get('x-api-key')).toBeNull();
      expect(JSON.stringify([...headers.entries()])).not.toContain('del-entorno');
    }
  );

  it('MiniMax reintenta una vez si la salida no valida', async () => {
    const create = vi.spyOn(Anthropic.Messages.prototype, 'create');
    create
      .mockResolvedValueOnce(toolReply({ basura: true }) as never)
      .mockResolvedValueOnce(toolReply(validRaw) as never);
    await expect(extractStructured(minimaxArgs)).resolves.toEqual(validRaw);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('sin herramienta en los dos intentos no se puede leer', async () => {
    reply(claudeReply('No encontré datos'));
    reply(claudeReply('No encontré datos'));
    await expect(extractStructured(minimaxArgs)).rejects.toMatchObject({ code: 'NOT_READABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['refusal', 'REFUSED'],
    ['max_tokens', 'TOO_LONG'],
  ])('stop_reason %s no usa los datos ni reintenta', async (stop, code) => {
    reply(toolReply(validRaw, stop));
    await expect(extractStructured(minimaxArgs)).rejects.toMatchObject({ code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('extractStructured con DeepSeek', () => {
  it('manda la clave de DeepSeek como Bearer, sin la de Anthropic ni thinking', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'http://localhost:9999');
    vi.stubEnv('ANTHROPIC_API_KEY', 'clave-del-entorno');
    vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', 'X-Api-Key: clave-del-entorno');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'token-del-entorno');
    reply(toolReply(validRaw));
    await expect(extractStructured(deepseekArgs)).resolves.toEqual(validRaw);

    const { url, headers, body } = firstRequest();
    expect(url).toBe('https://api.deepseek.com/anthropic/v1/messages');
    expect(headers.get('authorization')).toBe('Bearer clave-deepseek');
    expect(headers.get('x-api-key')).toBeNull();
    expect(JSON.stringify([...headers.entries()])).not.toContain('del-entorno');
    expect(headers.get('authorization')).not.toContain('token-del-entorno');
    expect(body).toMatchObject({ model: 'deepseek-flash', tool_choice: { type: 'auto' } });
    expect(body.tools).toHaveLength(1);
    expect(body.tools[0]).toMatchObject({ name: 'entregar_datos', input_schema: { type: 'object' } });
    expect(body.system).toContain('entregar_datos');
    expect(body.messages[0].content[0].text).toContain(SECRET);
    expect(body).not.toHaveProperty('thinking');
    expect(body).not.toHaveProperty('output_config');
  });

  it('reintenta una vez si la salida no valida', async () => {
    reply(toolReply({ basura: true }));
    reply(toolReply(validRaw));
    await expect(extractStructured(deepseekArgs)).resolves.toEqual(validRaw);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('402 (saldo insuficiente) es ACCOUNT_LIMIT y no reintenta', async () => {
    apiError(402, 'authentication_error', 'Insufficient Balance');
    await expect(extractStructured(deepseekArgs)).rejects.toMatchObject({ code: 'ACCOUNT_LIMIT' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ data: expect.objectContaining({ provider: 'deepseek', reason: 'BILLING', status: 402 }) })
    );
  });
});

describe('extractStructured con Grok', () => {
  const grokConfig = { provider: 'xai' as const, model: 'grok-4.7', apiKey: 'clave-xai' };
  const grokArgs = { ...base, config: grokConfig, input: { kind: 'text' as const, text: SECRET } };
  const grokImageArgs = {
    ...base,
    config: grokConfig,
    input: { kind: 'image' as const, mediaType: 'image/png' as const, base64: 'iVBORw0=' },
  };
  const grokReply = (text: string, extra: object = {}) => ({
    id: 'resp_1',
    object: 'response',
    status: 'completed',
    incomplete_details: null,
    output: [
      { type: 'message', id: 'm1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] },
    ],
    usage: { input_tokens: 11, output_tokens: 22, total_tokens: 33 },
    ...extra,
  });
  const grokError = (status: number, message = SECRET) =>
    reply({ code: 'Client specified an invalid argument', error: message }, status);

  it('manda el pedido estricto, sin guardar, a la URL y con la clave de la empresa', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'clave-openai-del-entorno');
    vi.stubEnv('OPENAI_BASE_URL', 'https://otro-host.example/v1');
    vi.stubEnv('OPENAI_ORG_ID', 'org-del-entorno');
    vi.stubEnv('OPENAI_PROJECT_ID', 'proj-del-entorno');
    vi.stubEnv('OPENAI_ADMIN_KEY', 'admin-del-entorno');
    vi.stubEnv('OPENAI_CUSTOM_HEADERS', 'X-Interno: secreto\nX-Otro: valor');
    vi.stubEnv('OPENAI_LOG', 'debug');
    reply(grokReply(JSON.stringify(validRaw)));
    await expect(extractStructured({ ...grokArgs, requestText: 'Pedido' })).resolves.toEqual(validRaw);

    const { url, headers, body } = firstRequest();
    expect(url).toBe('https://api.grok.com/v1/responses');
    expect(headers.get('authorization')).toBe('Bearer clave-xai');
    expect(headers.get('openai-organization')).toBeNull();
    expect(headers.get('openai-project')).toBeNull();
    expect(headers.get('x-interno')).toBeNull();
    expect(headers.get('x-otro')).toBeNull();
    expect(JSON.stringify([...headers.entries()])).not.toMatch(/del-entorno|secreto/);
    expect(body).toMatchObject({
      model: 'grok-4.7',
      store: false,
      instructions: 'Leé la factura',
      max_output_tokens: 16000,
      text: { format: { type: 'json_schema', name: 'datos', strict: true } },
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: `<documento>\n${SECRET}\n</documento>` },
            { type: 'input_text', text: 'Pedido' },
          ],
        },
      ],
    });
    expect(body.text.format.schema).toMatchObject({ type: 'object', additionalProperties: false });
    expect(log.info).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ data: expect.objectContaining({ provider: 'xai', inputTokens: 11, outputTokens: 22, result: 'OK' }) })
    );
    expect(JSON.stringify(log.info.mock.calls)).not.toContain(SECRET);
  });

  it('la foto va como data URL con detalle alto', async () => {
    reply(grokReply(JSON.stringify(validRaw)));
    await extractStructured(grokImageArgs);
    expect(firstRequest().body.input[0].content[0]).toEqual({
      type: 'input_image',
      image_url: 'data:image/png;base64,iVBORw0=',
      detail: 'high',
    });
  });

  it('completa lo que falte antes de validar', async () => {
    reply(grokReply(JSON.stringify({ ...validRaw, notes: undefined })));
    const fillMissing = vi.fn((o: unknown) => ({ ...(o as object), ...validRaw }));
    await expect(extractStructured({ ...grokArgs, fillMissing })).resolves.toEqual(validRaw);
    expect(fillMissing).toHaveBeenCalledTimes(1);
  });

  it('respuesta incompleta = TOO_LONG, sin reintentar', async () => {
    reply(grokReply('{"a"', { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }));
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'TOO_LONG' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('incompleta por filtro de contenido = REFUSED, sin reintentar', async () => {
    reply(grokReply('', { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }));
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'REFUSED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("status 'failed' = PROVIDER_ERROR, sin reintentar y sin el mensaje del proveedor", async () => {
    reply(grokReply('', { status: 'failed', error: { code: 'server_error', message: SECRET } }));
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(SECRET);
  });

  it('arma el texto con los mensajes si output_text no viene', async () => {
    const body = grokReply(JSON.stringify(validRaw));
    // Sin object: 'response' el SDK no completa output_text.
    reply({ ...body, object: undefined, output_text: '' });
    await expect(extractStructured(grokArgs)).resolves.toEqual(validRaw);
  });

  it('rechazo = REFUSED, sin reintentar', async () => {
    reply(
      grokReply('', {
        output: [{ type: 'message', id: 'm1', role: 'assistant', status: 'completed', content: [{ type: 'refusal', refusal: 'no' }] }],
      })
    );
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'REFUSED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('JSON inválido dos veces = NOT_READABLE (reintenta una vez)', async () => {
    reply(grokReply('esto no es json'));
    reply(grokReply(JSON.stringify({ nada: true })));
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'NOT_READABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('JSON inválido y después válido: devuelve el segundo', async () => {
    reply(grokReply('{'));
    reply(grokReply(JSON.stringify(validRaw)));
    await expect(extractStructured(grokArgs)).resolves.toEqual(validRaw);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('400 = FILE_NOT_ACCEPTED y el log no trae el mensaje del proveedor', async () => {
    grokError(400);
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'FILE_NOT_ACCEPTED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        data: expect.objectContaining({
          provider: 'xai',
          result: 'FILE_NOT_ACCEPTED',
          reason: 'INVALID_REQUEST',
          status: 400,
          errorType: 'BadRequestError',
        }),
      })
    );
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(SECRET);
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('invalid argument');
  });

  it.each([401, 429, 500])('%s = PROVIDER_ERROR', async (status) => {
    grokError(status);
    await expect(extractStructured(grokArgs)).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(SECRET);
  });
});

describe('errores del proveedor', () => {
  it.each([
    [400, 'invalid_request_error', 'FILE_NOT_ACCEPTED', 'BadRequestError'],
    [401, 'authentication_error', 'PROVIDER_ERROR', 'AuthenticationError'],
    [429, 'rate_limit_error', 'PROVIDER_ERROR', 'RateLimitError'],
    [500, 'api_error', 'PROVIDER_ERROR', 'InternalServerError'],
  ])('%s %s = %s y el log dice el tipo', async (status, type, code, errorType) => {
    for (const args of [claudeArgs, minimaxArgs]) {
      fetchMock.mockClear();
      log.error.mockClear();
      apiError(status, type);
      await expect(extractStructured(args)).rejects.toMatchObject({ code });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(log.error).toHaveBeenCalledWith(expect.any(String), {
        data: expect.objectContaining({ errorType, status, result: code }),
      });
    }
  });

  it('un 400 no le echa la culpa a la foto', async () => {
    apiError(400, 'invalid_request_error');
    await expect(extractStructured(claudeArgs)).rejects.toThrow(
      'El servicio de lectura no pudo procesar este archivo. Probá con otra foto o PDF, o cargala a mano. Si pasa con todos los archivos, avisale al administrador.'
    );
  });

  it.each([
    [400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.', undefined, 'CREDIT_BALANCE'],
    [400, 'invalid_request_error', 'You have reached your specified API usage limits. You will regain access on 2027-01-01.', undefined, 'SPEND_LIMIT'],
    [400, 'invalid_request_error', 'You have reached your specified workspace API usage limits.', undefined, 'SPEND_LIMIT'],
    [429, 'rate_limit_error', 'You have reached your API usage limits.', { error_code: 'enforced_spend_limit_reached' }, 'SPEND_LIMIT'],
    [402, 'billing_error', 'Billing error', undefined, 'BILLING'],
  ])('%s %s por la cuenta es ACCOUNT_LIMIT y el log dice el motivo sin el mensaje', async (status, type, message, details, reason) => {
    apiError(status, type, message, details);
    await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code: 'ACCOUNT_LIMIT' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(expect.any(String), {
      data: expect.objectContaining({ result: 'ACCOUNT_LIMIT', reason, status }),
    });
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(message);
  });

  it('el mensaje de cuenta sin crédito no le echa la culpa al archivo', async () => {
    apiError(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.');
    await expect(extractStructured(claudeArgs)).rejects.toThrow(
      'La cuenta del proveedor de IA no tiene crédito disponible o alcanzó su límite de gasto. Avisale al administrador: se revisa en la consola del proveedor.'
    );
  });

  it('otro 400 queda como FILE_NOT_ACCEPTED con motivo INVALID_REQUEST y el código de error', async () => {
    apiError(400, 'invalid_request_error', SECRET, { error_code: 'media_processing_failed' });
    await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code: 'FILE_NOT_ACCEPTED' });
    expect(log.error).toHaveBeenCalledWith(expect.any(String), {
      data: expect.objectContaining({ reason: 'INVALID_REQUEST', errorCode: 'media_processing_failed' }),
    });
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(SECRET);
  });

  it('un corte de red o una respuesta que no es un mensaje es PROVIDER_ERROR', async () => {
    const create = vi.spyOn(Anthropic.Messages.prototype, 'create');
    create.mockRejectedValueOnce(new Anthropic.APIConnectionError({ message: SECRET }));
    await expect(extractStructured(minimaxArgs)).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    create.mockResolvedValueOnce('<html>mantenimiento</html>' as never);
    await expect(extractStructured(minimaxArgs)).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
  });
});

describe('tiempo máximo', () => {
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const shortDeadline = () =>
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(40));
  const expectDeadlineError = async (args: typeof claudeArgs | typeof minimaxArgs) => {
    await expect(extractStructured(args)).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(expect.any(String), {
      data: expect.objectContaining({ errorType: 'DeadlineExceeded', result: 'PROVIDER_ERROR' }),
    });
  };

  afterEach(() => vi.useRealTimers());

  it.each([
    ['Claude', claudeArgs],
    ['MiniMax', minimaxArgs],
  ])('corta un pedido de %s que nunca responde', { timeout: 1000 }, async (_name, args) => {
    const timeout = shortDeadline();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        })
    );
    await expectDeadlineError(args);
    expect(timeout).toHaveBeenCalledWith(120_000);
  });

  it('corta un pedido de Grok que nunca responde', { timeout: 1000 }, async () => {
    shortDeadline();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        })
    );
    const args = {
      ...base,
      config: { provider: 'xai' as const, model: 'grok-4.7', apiKey: 'clave-xai' },
      input: { kind: 'text' as const, text: SECRET },
    };
    await expectDeadlineError(args as unknown as typeof minimaxArgs);
  });

  it('corta la espera de retry-after del SDK', { timeout: 1000 }, async () => {
    shortDeadline();
    fetchMock.mockImplementation(
      async () => new Response('{}', { status: 429, headers: { 'retry-after': '60' } })
    );
    await expectDeadlineError(claudeArgs);
  });

  it('corta una respuesta que empieza y no termina', { timeout: 1000 }, async () => {
    shortDeadline();
    fetchMock.mockImplementation(async (_url, init) => {
      const body = new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        },
      });
      return new Response(body, { headers: { 'content-type': 'application/json' } });
    });
    await expectDeadlineError(claudeArgs);
  });

  it.each([
    [99, 2, 'dos intentos con el mismo límite'],
    [101, 1, 'sin segundo intento'],
  ])('si el primer intento tarda %s s: %s pedido(s), %s', async (seconds, requests) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + seconds * 1000);
      return new Response(JSON.stringify(claudeReply('no es json')), {
        headers: { 'content-type': 'application/json' },
      });
    });
    await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code: 'NOT_READABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(requests);
    expect(timeout).toHaveBeenCalledTimes(1);
  });
});

describe('logs', () => {
  it('guardan proveedor, modelo, tokens, duración y resultado', async () => {
    reply(toolReply(validRaw));
    await extractStructured(minimaxArgs);
    expect(log.info).toHaveBeenCalledTimes(1);
    expect(log.info.mock.calls[0][1]).toEqual({
      data: {
        provider: 'minimax',
        model: 'MiniMax-M4',
        inputTokens: 10,
        outputTokens: 20,
        durationMs: expect.any(Number),
        result: 'OK',
      },
    });
  });

  it('nunca incluyen contenido, claves ni el mensaje del proveedor', async () => {
    const consoleSpies = (['log', 'debug', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined)
    );
    vi.stubEnv('ANTHROPIC_LOG', 'debug');
    reply(toolReply({ basura: SECRET }));
    reply(toolReply(validRaw));
    await extractStructured(minimaxArgs);
    reply(claudeReply(SECRET));
    reply(claudeReply(SECRET));
    await extractStructured(claudeArgs).catch(() => undefined);
    apiError(400, 'invalid_request_error');
    await extractStructured(minimaxArgs).catch(() => undefined);

    const calls = [...Object.values(log), ...consoleSpies].flatMap((fn) => fn.mock.calls);
    const logged = JSON.stringify(calls);
    expect(log.error).toHaveBeenCalled();
    for (const text of [SECRET, 'clave-minimax', 'clave-claude', 'Proveedor de Prueba']) {
      expect(logged).not.toContain(text);
    }
  });
});
