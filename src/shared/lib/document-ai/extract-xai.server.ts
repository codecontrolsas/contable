import 'server-only';

import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import OpenAI from 'openai';
import type { z } from 'zod';
import { CLIENT_OPTIONS } from './client-options';
import type { DocumentInput } from './types';

/** Fija: las facturas solo van a xAI, nunca a una URL que venga del entorno. */
export const XAI_BASE_URL = 'https://api.grok.com/v1';

type InputContent =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail: 'high' };

export interface XaiRequest<T extends z.ZodType> {
  model: string;
  schema: T;
  instructions: string;
  maxTokens: number;
  input: DocumentInput;
  requestText: string;
}

/** Lo que el núcleo necesita de una respuesta de Grok, con las mismas razones de corte que el resto. */
export interface XaiReply {
  stopReason: 'end_turn' | 'max_tokens' | 'refusal';
  usage: { input_tokens: number; output_tokens: number } | undefined;
  /** Texto de la respuesta (el JSON pedido). */
  text: string;
}

/** Nombres de los encabezados que el SDK agregaría solo desde OPENAI_CUSTOM_HEADERS. */
function envHeaderNames(): string[] {
  return (process.env.OPENAI_CUSTOM_HEADERS ?? '')
    .split('\n')
    .map((line) => line.slice(0, Math.max(line.indexOf(':'), 0)).trim())
    .filter(Boolean);
}

/**
 * Cliente de Grok (xAI, Responses API). El SDK de OpenAI lee variables de entorno: nada de eso puede
 * viajar a xAI ni cambiar la URL, la organización o el proyecto.
 */
export function createXaiClient(apiKey: string): OpenAI {
  return new OpenAI({
    ...CLIENT_OPTIONS,
    apiKey,
    baseURL: XAI_BASE_URL,
    organization: null,
    project: null,
    adminAPIKey: null,
    webhookSecret: null,
    defaultHeaders: Object.fromEntries(envHeaderNames().map((name) => [name, null])),
  });
}

function contentOf(input: DocumentInput, requestText: string): InputContent[] {
  const request: InputContent = { type: 'input_text', text: requestText };
  switch (input.kind) {
    case 'image':
      return [
        {
          type: 'input_image',
          image_url: `data:${input.mediaType};base64,${input.base64}`,
          detail: 'high',
        },
        request,
      ];
    case 'text':
      return [{ type: 'input_text', text: `<documento>\n${input.text}\n</documento>` }, request];
    case 'pdf':
      // prepareFile le manda a Grok el texto del PDF: un PDF crudo no es una entrada válida.
      throw new Error('Grok no recibe PDF crudo');
  }
}

/** Un pedido a Grok con salida JSON estricta. `store: false`: xAI no guarda el documento. */
export async function askGrok<T extends z.ZodType>(
  client: OpenAI,
  request: XaiRequest<T>,
  signal: AbortSignal
): Promise<XaiReply> {
  const response = await client.responses.create(
    {
      model: request.model,
      instructions: request.instructions,
      input: [{ role: 'user', content: contentOf(request.input, request.requestText) }],
      text: {
        format: {
          type: 'json_schema',
          name: 'datos',
          schema: zodOutputFormat(request.schema).schema,
          strict: true,
        },
      },
      max_output_tokens: request.maxTokens,
      store: false,
    },
    { signal }
  );
  // Una respuesta fallida no sirve ni reintentada: PROVIDER_ERROR (sin mensaje del proveedor).
  if (response.status === 'failed') throw new Error('La respuesta de Grok falló');
  const messages = response.output.flatMap((item) => (item.type === 'message' ? [item] : []));
  const refused = messages.some((item) => item.content.some((part) => part.type === 'refusal'));
  const filtered = response.incomplete_details?.reason === 'content_filter';
  // Si el SDK no completó `output_text`, se arma con los textos de los mensajes.
  const text =
    response.output_text ||
    messages
      .flatMap((item) => item.content)
      .map((part) => (part.type === 'output_text' ? part.text : ''))
      .join('');
  return {
    stopReason:
      response.status === 'incomplete' && !filtered
        ? 'max_tokens'
        : refused || filtered
          ? 'refusal'
          : 'end_turn',
    usage: response.usage
      ? { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens }
      : undefined,
    text,
  };
}
