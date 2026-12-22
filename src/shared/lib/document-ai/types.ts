import type { DocumentAiProvider } from '@/generated/prisma/enums';

export type DocumentAiProviderName = DocumentAiProvider;

export interface DocumentAiConfig {
  provider: DocumentAiProviderName;
  model: string;
  apiKey: string;
}

/** Alternativas al proveedor configurado: solo se usan con autorización expresa del usuario. */
export type DocumentAiAlternative = 'anthropic' | 'anthropic-backup';

export type DocumentInput =
  | { kind: 'image'; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }
  | { kind: 'pdf'; base64: string }
  | { kind: 'text'; text: string };
