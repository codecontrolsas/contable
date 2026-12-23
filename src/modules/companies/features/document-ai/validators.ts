import { z } from 'zod';

import { DocumentAiProvider } from '@/generated/prisma/enums';
import { isModelOfProvider } from '@/shared/lib/document-ai/models';
import type { DocumentAiProviderName } from '@/shared/lib/document-ai/types';

const keyField = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(20, 'La clave parece incompleta').optional()
);

const keysShape: Record<DocumentAiProviderName, typeof keyField> = {
  anthropic: keyField,
  minimax: keyField,
  xai: keyField,
  deepseek: keyField,
};

const clearKeysShape: Record<DocumentAiProviderName, z.ZodOptional<z.ZodBoolean>> = {
  anthropic: z.boolean().optional(),
  minimax: z.boolean().optional(),
  xai: z.boolean().optional(),
  deepseek: z.boolean().optional(),
};

export const documentAiSettingsSchema = z
  .object({
    provider: z.enum(DocumentAiProvider),
    model: z.string(),
    keys: z.object(keysShape).default({}),
    clearKeys: z.object(clearKeysShape).default({}),
  })
  .refine((value) => isModelOfProvider(value.provider, value.model), {
    path: ['model'],
    message: 'Elegí un modelo de la lista',
  });

export type DocumentAiSettingsInput = z.infer<typeof documentAiSettingsSchema>;

export interface DocumentAiKeyView {
  last4: string | null;
  unreadable: boolean;
}

export interface DocumentAiSettingsView {
  provider: DocumentAiProviderName;
  model: string;
  keys: Record<DocumentAiProviderName, DocumentAiKeyView>;
  encryptionReady: boolean;
}
