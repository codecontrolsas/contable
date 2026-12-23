import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';

import { logger } from '@/shared/lib/logger';

import { DOCUMENT_AI_MESSAGES } from './errors';
import { createXaiClient } from './extract-xai.server';
import { accountCauseOf, createClaudeClient, createDeepSeekClient, createMiniMaxClient } from './extract.server';
import type { DocumentAiConfig } from './types';

export type ConnectionTestResult = { ok: true } | { ok: false; error: string };

/**
 * Comprueba que la clave funcione. Claude y Grok: consultan el modelo elegido (sin costo). MiniMax y DeepSeek: un pedido de un
 * solo token. Nunca registra la clave ni el mensaje del proveedor.
 */
export async function testDocumentAiConnection(config: DocumentAiConfig): Promise<ConnectionTestResult> {
  try {
    if (config.provider === 'anthropic') {
      await createClaudeClient(config.apiKey).models.retrieve(config.model);
    } else if (config.provider === 'xai') {
      await createXaiClient(config.apiKey).models.retrieve(config.model);
    } else {
      const isDeepSeek = config.provider === 'deepseek';
      const client = isDeepSeek ? createDeepSeekClient(config.apiKey) : createMiniMaxClient(config.apiKey);
      await client.messages.create({
        model: config.model,
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ok' }],
        // DeepSeek razona por defecto: sin esto el pedido de 1 token no está garantizado.
        ...(isDeepSeek ? { thinking: { type: 'disabled' as const } } : {}),
      });
    }
    return { ok: true };
  } catch (error) {
    const status =
      error instanceof Anthropic.APIError || error instanceof OpenAI.APIError ? error.status : undefined;
    if (error instanceof Anthropic.APIError && accountCauseOf(error)) {
      return { ok: false, error: DOCUMENT_AI_MESSAGES.ACCOUNT_LIMIT };
    }
    if (status === 401 || status === 403) return { ok: false, error: 'La clave no es válida.' };
    if (status === 404 && (config.provider === 'anthropic' || config.provider === 'xai')) {
      return { ok: false, error: 'Tu cuenta no tiene acceso al modelo elegido.' };
    }
    logger.warn('Falló la prueba de conexión con el proveedor de IA', {
      data: { provider: config.provider, model: config.model, status: status ?? null },
    });
    return { ok: false, error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR };
  }
}
