import 'server-only';

import { logger } from '@/shared/lib/logger';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { DocumentAiError, type DocumentAiErrorCode } from './errors';
import type { DocumentAiConfig, DocumentInput } from './types';

const MINIMAX_BASE_URL = 'https://api.minimax.io/anthropic';
const DEEPSEEK_BASE_URL = 'https://api.deepseek.com/anthropic';
const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const TOOL_NAME = 'entregar_datos';
const MAX_ATTEMPTS = 2;
/** Tiempo máximo de toda la lectura: intentos, reintentos del SDK y sus esperas. */
const DEADLINE_MS = 120_000;
/** Con menos tiempo que esto no se empieza otro intento. */
const MIN_ATTEMPT_MS = 20_000;
const CLIENT_OPTIONS = {
  timeout: DEADLINE_MS,
  maxRetries: 1,
  // El SDK, con ANTHROPIC_LOG=debug, escribe en consola el contenido de los pedidos.
  logLevel: 'off',
} as const;

interface ExtractArgs<T extends z.ZodType> {
  config: DocumentAiConfig;
  input: DocumentInput;
  schema: T;
  instructions: string;
  maxTokens: number;
  /** Completa lo que falte en la salida de MiniMax y DeepSeek antes de validarla (Claude ya cumple el esquema). */
  fillMissing?: (output: unknown) => unknown;
  /** Con Claude, marca el documento para la caché de prompts (varias lecturas del mismo archivo). MiniMax lo ignora. */
  cacheDocument?: boolean;
  /** Pedido que va después del documento, en el mensaje del usuario. */
  requestText?: string;
}

/** `data` es `null` si la respuesta no cumple el esquema. */
interface Reply<T extends z.ZodType> {
  message: Pick<Anthropic.Message, 'stop_reason' | 'usage'>;
  data: z.infer<T> | null;
}

function userContent(
  input: DocumentInput,
  cacheDocument = false,
  requestText = 'Extraé los datos de este documento.'
): Anthropic.ContentBlockParam[] {
  const cache = cacheDocument ? { cache_control: { type: 'ephemeral' as const } } : {};
  const request = { type: 'text' as const, text: requestText };
  switch (input.kind) {
    case 'pdf':
      return [
        {
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: input.base64 },
          ...cache,
        },
        request,
      ];
    case 'image':
      return [
        {
          type: 'image',
          source: { type: 'base64', media_type: input.mediaType, data: input.base64 },
          ...cache,
        },
        request,
      ];
    case 'text':
      return [{ type: 'text', text: `<documento>\n${input.text}\n</documento>` }, request];
  }
}

/** Cliente de Claude. Sus pedidos pueden llevar facturas: ver la regla de baseURL. */
export function createClaudeClient(apiKey: string): Anthropic {
  return new Anthropic({
    ...CLIENT_OPTIONS,
    apiKey,
    // En producción las facturas van solo a la API oficial: un ANTHROPIC_BASE_URL suelto en el
    // entorno no las puede desviar. Fuera de producción se respeta (pruebas y stub local).
    ...(process.env.NODE_ENV === 'production' && { baseURL: ANTHROPIC_BASE_URL }),
  });
}

/** Cliente de un proveedor con API compatible con la de Anthropic (Bearer, sin claves del entorno). */
function createCompatibleClient(baseURL: string, apiKey: string): Anthropic {
  return new Anthropic({
    ...CLIENT_OPTIONS,
    baseURL,
    authToken: apiKey,
    // Que nunca viaje a otro proveedor una clave de Anthropic del entorno: ni ANTHROPIC_API_KEY ni la que
    // pueda traer ANTHROPIC_CUSTOM_HEADERS, que el SDK agrega solo y estos encabezados pisan.
    apiKey: null,
    defaultHeaders: { Authorization: `Bearer ${apiKey}`, 'X-Api-Key': null },
  });
}

/** Cliente de MiniMax (API compatible con la de Anthropic). */
export function createMiniMaxClient(apiKey: string): Anthropic {
  return createCompatibleClient(MINIMAX_BASE_URL, apiKey);
}

/** Cliente de DeepSeek (API compatible con la de Anthropic). */
export function createDeepSeekClient(apiKey: string): Anthropic {
  return createCompatibleClient(DEEPSEEK_BASE_URL, apiKey);
}

async function askClaude<T extends z.ZodType>(
  args: ExtractArgs<T>,
  signal: AbortSignal
): Promise<Reply<T>> {
  const client = createClaudeClient(args.config.apiKey);
  const format = zodOutputFormat(args.schema);
  const message = await client.messages.parse(
    {
      model: args.config.model,
      max_tokens: args.maxTokens,
      thinking: { type: 'adaptive' },
      output_config: {
        effort: 'medium',
        format: {
          ...format,
          // El parse del SDK lanza con texto inválido y taparía un rechazo o una respuesta cortada.
          parse: (content: string): z.infer<T> | null => {
            try {
              return format.parse(content);
            } catch {
              return null;
            }
          },
        },
      },
      system: args.instructions,
      messages: [{ role: 'user', content: userContent(args.input, args.cacheDocument, args.requestText) }],
    },
    { signal }
  );
  return { message, data: message.parsed_output };
}

/** MiniMax y DeepSeek: misma herramienta, sin `thinking` ni `output_config`. */
async function askWithTool<T extends z.ZodType>(
  client: Anthropic,
  args: ExtractArgs<T>,
  signal: AbortSignal
): Promise<Reply<T>> {
  const message = await client.messages.create(
    {
      model: args.config.model,
      max_tokens: args.maxTokens,
      // Con 'auto' alcanza para ambos (DeepSeek rechaza 'any' y 'tool' en su modo por defecto): la herramienta se pide en las instrucciones.
      system: `${args.instructions}\n\nEntregá el resultado llamando una sola vez a la herramienta ${TOOL_NAME}, sin responder con texto.`,
      messages: [{ role: 'user', content: userContent(args.input, false, args.requestText) }],
      tools: [
        {
          name: TOOL_NAME,
          description: 'Entrega los datos leídos del documento.',
          input_schema: { ...z.toJSONSchema(args.schema), type: 'object' },
        },
      ],
      tool_choice: { type: 'auto' },
    },
    { signal }
  );
  const call = message.content.find(
    (block): block is Anthropic.ToolUseBlock =>
      block.type === 'tool_use' && block.name === TOOL_NAME
  );
  const output = args.fillMissing ? args.fillMissing(call?.input) : call?.input;
  const parsed = args.schema.safeParse(output);
  return { message, data: parsed.success ? parsed.data : null };
}

function resultOf(reply: Reply<z.ZodType>): 'OK' | 'INVALID_OUTPUT' | 'REFUSED' | 'TOO_LONG' {
  const { stop_reason } = reply.message;
  if (stop_reason === 'refusal') return 'REFUSED';
  // Respuesta cortada: aunque valide, puede faltarle una parte. Reintentar daría lo mismo.
  if (stop_reason === 'max_tokens' || stop_reason === 'model_context_window_exceeded') {
    return 'TOO_LONG';
  }
  return reply.data === null ? 'INVALID_OUTPUT' : 'OK';
}

/** Por qué la cuenta del proveedor rechazó el pedido: no es culpa del archivo. */
type AccountCause = 'CREDIT_BALANCE' | 'SPEND_LIMIT' | 'BILLING' | 'ORGANIZATION_ON_HOLD';

/** Códigos de `error.details.error_code` que hablan de la cuenta. */
const ACCOUNT_ERROR_CODES: Record<string, AccountCause> = {
  enforced_spend_limit_reached: 'SPEND_LIMIT',
  contract_spend_limit_reached: 'SPEND_LIMIT',
  linked_organization_spend_limit_reached: 'SPEND_LIMIT',
  organization_on_hold: 'ORGANIZATION_ON_HOLD',
};

/**
 * Si el error es de la cuenta (sin crédito, límite de gasto, facturación). Los 400 por falta de
 * crédito o por el límite de gasto que fija la organización no traen código: se reconocen por el
 * comienzo del mensaje que documenta Anthropic. Si la redacción cambia, queda FILE_NOT_ACCEPTED.
 */
function accountCauseOf(error: InstanceType<typeof Anthropic.APIError>): AccountCause | null {
  const byCode = error.errorCode ? ACCOUNT_ERROR_CODES[error.errorCode] : undefined;
  if (byCode) return byCode;
  if (error.status === 402 || error.type === 'billing_error') return 'BILLING';
  if (error.status !== 400) return null;
  const message = error.apiMessage ?? '';
  if (/^your credit balance is too low/i.test(message)) return 'CREDIT_BALANCE';
  if (/^you have reached your specified (workspace )?api usage limits/i.test(message)) {
    return 'SPEND_LIMIT';
  }
  return null;
}

/** Código para el usuario y motivo para el log (una categoría fija, nunca el mensaje). */
function classifyError(error: unknown): { code: DocumentAiErrorCode; reason?: string } {
  if (!(error instanceof Anthropic.APIError)) return { code: 'PROVIDER_ERROR' };
  const cause = accountCauseOf(error);
  if (cause) return { code: 'ACCOUNT_LIMIT', reason: cause };
  // 400: puede ser el archivo o la forma del pedido, y reintentar más tarde no sirve.
  if (error instanceof Anthropic.BadRequestError) {
    return { code: 'FILE_NOT_ACCEPTED', reason: 'INVALID_REQUEST' };
  }
  return { code: 'PROVIDER_ERROR' };
}

/** Nombre del error para el log, sin su mensaje. */
function errorTypeOf(error: unknown, deadline: AbortSignal): string {
  const answered = error instanceof Anthropic.APIError && error.status !== undefined;
  if (deadline.aborted && !answered) return 'DeadlineExceeded';
  return error instanceof Error ? error.name : 'desconocido';
}

/** Un pedido al proveedor; `null` si la salida no cumple el esquema. */
async function attempt<T extends z.ZodType>(
  args: ExtractArgs<T>,
  deadline: AbortSignal
): Promise<z.infer<T> | null> {
  const { provider, model } = args.config;
  // Grok se conecta en la tarea siguiente: hasta entonces, error explícito.
  if (provider === 'xai') throw new DocumentAiError('PROVIDER_ERROR');
  const startedAt = Date.now();
  let reply: Reply<T>;
  try {
    reply = await (provider === 'anthropic'
      ? askClaude(args, deadline)
      : askWithTool(
          provider === 'deepseek'
            ? createDeepSeekClient(args.config.apiKey)
            : createMiniMaxClient(args.config.apiKey),
          args,
          deadline
        ));
  } catch (error) {
    const { code, reason } = classifyError(error);
    // El mensaje del proveedor no se registra: puede citar el documento.
    logger.error('Falló la lectura del documento con IA', {
      data: {
        provider,
        model,
        durationMs: Date.now() - startedAt,
        result: code,
        errorType: errorTypeOf(error, deadline),
        ...(reason && { reason }),
        ...(error instanceof Anthropic.APIError && {
          status: error.status,
          apiErrorType: error.type,
          errorCode: error.errorCode,
          requestId: error.requestID,
        }),
      },
    });
    throw new DocumentAiError(code);
  }

  const result = resultOf(reply);
  logger.info('Lectura de documento con IA', {
    data: {
      provider,
      model,
      inputTokens: reply.message.usage?.input_tokens,
      outputTokens: reply.message.usage?.output_tokens,
      durationMs: Date.now() - startedAt,
      result,
    },
  });
  if (result === 'REFUSED' || result === 'TOO_LONG') throw new DocumentAiError(result);
  return reply.data;
}

/**
 * Le pide al proveedor los datos del documento y los valida con el esquema. Si la salida no valida,
 * reintenta una vez con el mismo modelo, si queda tiempo: todo junto tarda 120 s como máximo. Nunca prueba con otro modelo ni proveedor: eso requiere
 * autorización expresa del usuario.
 */
export async function extractStructured<T extends z.ZodType>(
  args: ExtractArgs<T>
): Promise<z.infer<T>> {
  const startedAt = Date.now();
  const deadline = AbortSignal.timeout(DEADLINE_MS);
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const remaining = DEADLINE_MS - (Date.now() - startedAt);
    if (i > 0 && remaining < MIN_ATTEMPT_MS) break;
    const data = await attempt(args, deadline);
    if (data !== null) return data;
  }
  throw new DocumentAiError('NOT_READABLE');
}
