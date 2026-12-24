-- DropIndex
DROP INDEX "contacts_contractor_id_key";

-- DropIndex
DROP INDEX "contacts_lead_id_key";

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "is_primary" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "contacts_lead_id_idx" ON "contacts"("lead_id");

-- CreateIndex
CREATE INDEX "contacts_contractor_id_idx" ON "contacts"("contractor_id");

-- Los contactos ya vinculados pasan a ser el contacto principal de su lead o cliente
UPDATE "contacts" SET "is_primary" = true WHERE "lead_id" IS NOT NULL OR "contractor_id" IS NOT NULL;
