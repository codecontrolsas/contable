import { z } from 'zod';

import type { DocumentAiProvider } from '@/generated/prisma/enums';
import { isModelOfProvider } from '@/shared/lib/document-ai/models';

const keyField = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(20, 'La clave parece incompleta').optional()
);

export const documentAiSettingsSchema = z
  .object({
    provider: z.enum(['anthropic', 'minimax']),
    model: z.string(),
    anthropicKey: keyField,
    minimaxKey: keyField,
    clearAnthropicKey: z.boolean().optional(),
    clearMinimaxKey: z.boolean().optional(),
  })
  .refine((value) => isModelOfProvider(value.provider, value.model), {
    path: ['model'],
    message: 'Elegí un modelo de la lista',
  });

export type DocumentAiSettingsInput = z.infer<typeof documentAiSettingsSchema>;

export interface DocumentAiSettingsView {
  provider: DocumentAiProvider;
  model: string;
  anthropicKeyLast4: string | null;
  minimaxKeyLast4: string | null;
  anthropicKeyUnreadable: boolean;
  minimaxKeyUnreadable: boolean;
  encryptionReady: boolean;
}
