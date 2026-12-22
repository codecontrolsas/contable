-- AlterTable
ALTER TABLE "arca_credentials" ADD COLUMN     "alias" VARCHAR(60),
ADD COLUMN     "certificate_expires_at" TIMESTAMP(3),
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "certificate" DROP NOT NULL;

-- AlterTable
ALTER TABLE "sales_invoices" ALTER COLUMN "number" DROP NOT NULL;

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iibb_collected_fkey" TO "accounting_settings_perception_iibb_collected_account_id_fkey";

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iibb_suffered_fkey" TO "accounting_settings_perception_iibb_suffered_account_id_fkey";

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iva_collected_fkey" TO "accounting_settings_perception_iva_collected_account_id_fkey";

-- RenameForeignKey
ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iva_suffered_fkey" TO "accounting_settings_perception_iva_suffered_account_id_fkey";

-- Una sola credencial activa por empresa
CREATE UNIQUE INDEX "arca_credentials_one_active" ON "arca_credentials"("company_id") WHERE "is_active";

-- Normalizar CUIT existentes a solo dígitos
UPDATE "arca_credentials" SET "cuit" = regexp_replace("cuit", '\D', '', 'g');
