import 'server-only';

import { logger } from '@/shared/lib/logger';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { DocumentAiError } from './errors';
import type { DocumentAiConfig, DocumentInput } from './types';

const MINIMAX_BASE_URL = 'https://api.minimax.io/anthropic';
const TOOL_NAME = 'entregar_datos';
const MAX_ATTEMPTS = 2;
const CLIENT_OPTIONS = {
  timeout: 120_000,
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
}

/** `data` es `null` si la respuesta no cumple el esquema. */
interface Reply<T extends z.ZodType> {
  message: Pick<Anthropic.Message, 'stop_reason' | 'usage'>;
  data: z.infer<T> | null;
}

function userContent(input: DocumentInput): Anthropic.ContentBlockParam[] {
  const request = { type: 'text' as const, text: 'Extraé los datos de este documento.' };
  switch (input.kind) {
    case 'pdf':
      return [
        {
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: input.base64 },
        },
        request,
      ];
    case 'image':
      return [
        {
          type: 'image',
          source: { type: 'base64', media_type: input.mediaType, data: input.base64 },
        },
        request,
      ];
    case 'text':
      return [{ type: 'text', text: `<documento>\n${input.text}\n</documento>` }, request];
  }
}

async function askClaude<T extends z.ZodType>(args: ExtractArgs<T>): Promise<Reply<T>> {
  const client = new Anthropic({ ...CLIENT_OPTIONS, apiKey: args.config.apiKey });
  const format = zodOutputFormat(args.schema);
  const message = await client.messages.parse({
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
    messages: [{ role: 'user', content: userContent(args.input) }],
  });
  return { message, data: message.parsed_output };
}

async function askMiniMax<T extends z.ZodType>(args: ExtractArgs<T>): Promise<Reply<T>> {
  const client = new Anthropic({
    ...CLIENT_OPTIONS,
    baseURL: MINIMAX_BASE_URL,
    authToken: args.config.apiKey,
    apiKey: null, // que nunca viaje a MiniMax la ANTHROPIC_API_KEY del entorno
  });
  const message = await client.messages.create({
    model: args.config.model,
    max_tokens: args.maxTokens,
    // Solo acepta tool_choice 'auto': la herramienta se pide en las instrucciones.
    system: `${args.instructions}\n\nEntregá el resultado llamando una sola vez a la herramienta ${TOOL_NAME}, sin responder con texto.`,
    messages: [{ role: 'user', content: userContent(args.input) }],
    tools: [
      {
        name: TOOL_NAME,
        description: 'Entrega los datos leídos del documento.',
        input_schema: { ...z.toJSONSchema(args.schema), type: 'object' },
      },
    ],
    tool_choice: { type: 'auto' },
  });
  const call = message.content.find(
    (block): block is Anthropic.ToolUseBlock =>
      block.type === 'tool_use' && block.name === TOOL_NAME
  );
  const parsed = args.schema.safeParse(call?.input);
  return { message, data: parsed.success ? parsed.data : null };
}

function resultOf(reply: Reply<z.ZodType>): 'OK' | 'INVALID_OUTPUT' | 'REFUSED' | 'NOT_READABLE' {
  const { stop_reason } = reply.message;
  if (stop_reason === 'refusal') return 'REFUSED';
  // Respuesta cortada: aunque valide, puede faltarle una parte.
  if (stop_reason === 'max_tokens' || stop_reason === 'model_context_window_exceeded') {
    return 'NOT_READABLE';
  }
  return reply.data === null ? 'INVALID_OUTPUT' : 'OK';
}

/** Un pedido al proveedor; `null` si la salida no cumple el esquema. */
async function attempt<T extends z.ZodType>(args: ExtractArgs<T>): Promise<z.infer<T> | null> {
  const { provider, model } = args.config;
  const startedAt = Date.now();
  let reply: Reply<T>;
  try {
    reply = await (provider === 'anthropic' ? askClaude(args) : askMiniMax(args));
  } catch (error) {
    // 400 = el proveedor no pudo con el archivo; reintentar más tarde no sirve.
    const code = error instanceof Anthropic.BadRequestError ? 'NOT_READABLE' : 'PROVIDER_ERROR';
    // El mensaje del proveedor no se registra: puede citar el documento.
    logger.error('Falló la lectura del documento con IA', {
      data: {
        provider,
        model,
        durationMs: Date.now() - startedAt,
        result: code,
        errorType: error instanceof Error ? error.name : 'desconocido',
        ...(error instanceof Anthropic.APIError && {
          status: error.status,
          apiErrorType: error.type,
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
  if (result === 'REFUSED' || result === 'NOT_READABLE') throw new DocumentAiError(result);
  return reply.data;
}

/**
 * Le pide al proveedor los datos del documento y los valida con el esquema. Si la salida no valida,
 * reintenta una vez con el mismo modelo. Nunca prueba con otro modelo ni proveedor: eso requiere
 * autorización expresa del usuario.
 */
export async function extractStructured<T extends z.ZodType>(
  args: ExtractArgs<T>
): Promise<z.infer<T>> {
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const data = await attempt(args);
    if (data !== null) return data;
  }
  throw new DocumentAiError('NOT_READABLE');
}
