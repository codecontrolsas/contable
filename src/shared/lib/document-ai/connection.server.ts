import 'server-only';

import Anthropic from '@anthropic-ai/sdk';

import { logger } from '@/shared/lib/logger';

import { DOCUMENT_AI_MESSAGES } from './errors';
import { createClaudeClient, createDeepSeekClient, createMiniMaxClient } from './extract.server';
import type { DocumentAiConfig } from './types';

export type ConnectionTestResult = { ok: true } | { ok: false; error: string };

/**
 * Comprueba que la clave funcione. Claude: consulta el modelo elegido (sin costo). MiniMax y DeepSeek: un pedido de un
 * solo token. Nunca registra la clave ni el mensaje del proveedor.
 */
export async function testDocumentAiConnection(config: DocumentAiConfig): Promise<ConnectionTestResult> {
  try {
    if (config.provider === 'anthropic') {
      await createClaudeClient(config.apiKey).models.retrieve(config.model);
    } else if (config.provider === 'xai') {
      // Grok se conecta en la tarea siguiente; mientras tanto no se manda su clave a otro proveedor.
      return { ok: false, error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR };
    } else {
      const client =
        config.provider === 'deepseek'
          ? createDeepSeekClient(config.apiKey)
          : createMiniMaxClient(config.apiKey);
      await client.messages.create({
        model: config.model,
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ok' }],
      });
    }
    return { ok: true };
  } catch (error) {
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    if (status === 401 || status === 403) return { ok: false, error: 'La clave no es válida.' };
    if (status === 404 && config.provider === 'anthropic') {
      return { ok: false, error: 'Tu cuenta no tiene acceso al modelo elegido.' };
    }
    logger.warn('Falló la prueba de conexión con el proveedor de IA', {
      data: { provider: config.provider, model: config.model, status: status ?? null },
    });
    return { ok: false, error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR };
  }
}
