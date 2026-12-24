-- CreateEnum
CREATE TYPE "crm_opportunity_stage" AS ENUM ('CONTACT', 'QUOTE_SENT', 'NEGOTIATION', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "crm_loss_reason" AS ENUM ('PRICE', 'COMPETITOR', 'NO_BUDGET', 'NO_RESPONSE', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "crm_system_event" ADD VALUE 'OPPORTUNITY_CREATED';
ALTER TYPE "crm_system_event" ADD VALUE 'OPPORTUNITY_STAGE_CHANGED';
ALTER TYPE "crm_system_event" ADD VALUE 'OPPORTUNITY_WON';
ALTER TYPE "crm_system_event" ADD VALUE 'OPPORTUNITY_LOST';

-- AlterTable
ALTER TABLE "crm_activities" ADD COLUMN     "opportunity_id" UUID;

-- AlterTable
ALTER TABLE "crm_commitments" ADD COLUMN     "opportunity_id" UUID;

-- AlterTable
ALTER TABLE "crm_emails" ADD COLUMN     "opportunity_id" UUID;

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "opportunity_id" UUID;

-- CreateTable
CREATE TABLE "crm_opportunities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "stage" "crm_opportunity_stage" NOT NULL DEFAULT 'CONTACT',
    "amount" DECIMAL(12,2),
    "currency" "currency" NOT NULL DEFAULT 'ARS',
    "expected_close_date" DATE,
    "loss_reason" "crm_loss_reason",
    "loss_note" TEXT,
    "stage_changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "company_id" UUID NOT NULL,
    "lead_id" UUID,
    "contractor_id" UUID,

    CONSTRAINT "crm_opportunities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_opportunities_company_id_stage_idx" ON "crm_opportunities"("company_id", "stage");

-- CreateIndex
CREATE INDEX "crm_opportunities_lead_id_idx" ON "crm_opportunities"("lead_id");

-- CreateIndex
CREATE INDEX "crm_opportunities_contractor_id_idx" ON "crm_opportunities"("contractor_id");

-- CreateIndex
CREATE INDEX "crm_activities_opportunity_id_idx" ON "crm_activities"("opportunity_id");

-- CreateIndex
CREATE INDEX "crm_commitments_opportunity_id_idx" ON "crm_commitments"("opportunity_id");

-- CreateIndex
CREATE INDEX "crm_emails_opportunity_id_idx" ON "crm_emails"("opportunity_id");

-- CreateIndex
CREATE INDEX "quotes_opportunity_id_idx" ON "quotes"("opportunity_id");

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_emails" ADD CONSTRAINT "crm_emails_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permiso nuevo "commercial.opportunities" (Oportunidades). Se copia a quienes ya gestionan Leads,
-- con las mismas acciones. Los owners lo tienen siempre. Solo inserta; no borra permisos.

INSERT INTO "company_role_permissions" ("role_id", "module", "action_id")
SELECT "role_id", 'commercial.opportunities', "action_id"
FROM "company_role_permissions"
WHERE "module" = 'commercial.leads'
ON CONFLICT ("role_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_member_permissions" ("member_id", "module", "action_id", "is_granted", "assigned_by")
SELECT "member_id", 'commercial.opportunities', "action_id", "is_granted", "assigned_by"
FROM "company_member_permissions"
WHERE "module" = 'commercial.leads'
ON CONFLICT ("member_id", "module", "action_id") DO NOTHING;
