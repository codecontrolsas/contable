-- CreateEnum
CREATE TYPE "document_ai_provider" AS ENUM ('anthropic', 'minimax');

-- CreateTable
CREATE TABLE "company_document_ai_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "provider" "document_ai_provider" NOT NULL DEFAULT 'anthropic',
    "model" TEXT NOT NULL,
    "anthropic_key" BYTEA,
    "anthropic_key_last4" TEXT,
    "minimax_key" BYTEA,
    "minimax_key_last4" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_document_ai_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_document_ai_settings_company_id_key" ON "company_document_ai_settings"("company_id");

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iibb_collected_fkey" TO "accounting_settings_perception_iibb_collected_account_id_fkey";

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iibb_suffered_fkey" TO "accounting_settings_perception_iibb_suffered_account_id_fkey";

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iva_collected_fkey" TO "accounting_settings_perception_iva_collected_account_id_fkey";

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iva_suffered_fkey" TO "accounting_settings_perception_iva_suffered_account_id_fkey";

-- AddForeignKey
ALTER TABLE "company_document_ai_settings" ADD CONSTRAINT "company_document_ai_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
