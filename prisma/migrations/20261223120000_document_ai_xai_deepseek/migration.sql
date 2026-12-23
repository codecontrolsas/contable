-- Grok (xAI) y DeepSeek como proveedores de la lectura con IA
ALTER TYPE "document_ai_provider" ADD VALUE 'xai';
ALTER TYPE "document_ai_provider" ADD VALUE 'deepseek';

ALTER TABLE "company_document_ai_settings"
  ADD COLUMN "xai_key" BYTEA,
  ADD COLUMN "xai_key_last4" TEXT,
  ADD COLUMN "deepseek_key" BYTEA,
  ADD COLUMN "deepseek_key_last4" TEXT;
