-- AlterTable
ALTER TABLE "arca_credentials" ADD COLUMN     "alias" VARCHAR(60),
ADD COLUMN     "certificate_expires_at" TIMESTAMP(3),
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "certificate" DROP NOT NULL;

-- AlterTable
ALTER TABLE "sales_invoices" ALTER COLUMN "number" DROP NOT NULL;

-- Drift de 20260625110000_iva_alicuotas_and_perceptions: Prisma pide renombrar estos FK
-- (nombres truncados por Postgres). Idempotente: solo renombra si el nombre viejo existe
-- y el nuevo no (bases creadas con db push ya tienen el nombre nuevo).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iibb_collected_fkey')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iibb_collected_account_id_fkey') THEN
    ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iibb_collected_fkey" TO "accounting_settings_perception_iibb_collected_account_id_fkey";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iibb_suffered_fkey')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iibb_suffered_account_id_fkey') THEN
    ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iibb_suffered_fkey" TO "accounting_settings_perception_iibb_suffered_account_id_fkey";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iva_collected_fkey')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iva_collected_account_id_fkey') THEN
    ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iva_collected_fkey" TO "accounting_settings_perception_iva_collected_account_id_fkey";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iva_suffered_fkey')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accounting_settings_perception_iva_suffered_account_id_fkey') THEN
    ALTER TABLE "accounting_settings" RENAME CONSTRAINT "accounting_settings_perception_iva_suffered_fkey" TO "accounting_settings_perception_iva_suffered_account_id_fkey";
  END IF;
END $$;

-- Activar una credencial por empresa entre las que ya tienen certificado (prefiere PRODUCCION)
UPDATE "arca_credentials" SET "is_active" = true
WHERE "id" IN (
  SELECT DISTINCT ON ("company_id") "id" FROM "arca_credentials"
  WHERE "certificate" IS NOT NULL
  ORDER BY "company_id", ("environment" = 'PRODUCCION') DESC, "updated_at" DESC
);

-- Una sola credencial activa por empresa
CREATE UNIQUE INDEX "arca_credentials_one_active" ON "arca_credentials"("company_id") WHERE "is_active";

-- Normalizar CUIT existentes a solo dígitos
UPDATE "arca_credentials" SET "cuit" = regexp_replace("cuit", '\D', '', 'g');
