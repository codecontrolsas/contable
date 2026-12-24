-- CreateEnum
CREATE TYPE "crm_activity_type" AS ENUM ('CALL', 'MEETING', 'VISIT', 'EMAIL', 'WHATSAPP', 'NOTE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "crm_system_event" AS ENUM ('LEAD_STATUS_CHANGED', 'LEAD_CONVERTED', 'QUOTE_SENT', 'QUOTE_ACCEPTED', 'QUOTE_REJECTED', 'QUOTE_EXPIRED', 'EMAIL_SENT', 'EMAIL_REPLIED', 'COMMITMENT_DONE');

-- CreateEnum
CREATE TYPE "crm_commitment_party" AS ENUM ('US', 'THEM');

-- CreateEnum
CREATE TYPE "crm_commitment_status" AS ENUM ('PENDING', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "crm_email_status" AS ENUM ('PENDING', 'SENT', 'REPLIED', 'DISCARDED');

-- CreateTable
CREATE TABLE "crm_activities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" "crm_activity_type" NOT NULL,
    "system_event" "crm_system_event",
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "summary" TEXT NOT NULL,
    "agreements" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "company_id" UUID NOT NULL,
    "lead_id" UUID,
    "contractor_id" UUID,
    "contact_id" UUID,
    "quote_id" UUID,
    "email_id" UUID,

    CONSTRAINT "crm_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_commitments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "description" TEXT NOT NULL,
    "party" "crm_commitment_party" NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "crm_commitment_status" NOT NULL DEFAULT 'PENDING',
    "completed_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "company_id" UUID NOT NULL,
    "lead_id" UUID,
    "contractor_id" UUID,
    "contact_id" UUID,
    "activity_id" UUID,
    "email_id" UUID,

    CONSTRAINT "crm_commitments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_emails" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "to_email" TEXT,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "crm_email_status" NOT NULL DEFAULT 'PENDING',
    "send_on" DATE,
    "sent_at" TIMESTAMP(3),
    "replied_at" TIMESTAMP(3),
    "reply_summary" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "company_id" UUID NOT NULL,
    "lead_id" UUID,
    "contractor_id" UUID,
    "contact_id" UUID,
    "quote_id" UUID,

    CONSTRAINT "crm_emails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_activities_company_id_lead_id_occurred_at_idx" ON "crm_activities"("company_id", "lead_id", "occurred_at");

-- CreateIndex
CREATE INDEX "crm_activities_company_id_contractor_id_occurred_at_idx" ON "crm_activities"("company_id", "contractor_id", "occurred_at");

-- CreateIndex
CREATE INDEX "crm_commitments_company_id_status_due_date_idx" ON "crm_commitments"("company_id", "status", "due_date");

-- CreateIndex
CREATE INDEX "crm_emails_company_id_status_idx" ON "crm_emails"("company_id", "status");

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_email_id_fkey" FOREIGN KEY ("email_id") REFERENCES "crm_emails"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "crm_activities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_email_id_fkey" FOREIGN KEY ("email_id") REFERENCES "crm_emails"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_emails" ADD CONSTRAINT "crm_emails_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_emails" ADD CONSTRAINT "crm_emails_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_emails" ADD CONSTRAINT "crm_emails_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_emails" ADD CONSTRAINT "crm_emails_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_emails" ADD CONSTRAINT "crm_emails_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permiso nuevo "commercial.followup" (Seguimiento). Se copia a quienes ya gestionan Leads,
-- con las mismas acciones. Los owners lo tienen siempre. Solo inserta; no borra permisos.

INSERT INTO "company_role_permissions" ("role_id", "module", "action_id")
SELECT "role_id", 'commercial.followup', "action_id"
FROM "company_role_permissions"
WHERE "module" = 'commercial.leads'
ON CONFLICT ("role_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_member_permissions" ("member_id", "module", "action_id", "is_granted", "assigned_by")
SELECT "member_id", 'commercial.followup', "action_id", "is_granted", "assigned_by"
FROM "company_member_permissions"
WHERE "module" = 'commercial.leads'
ON CONFLICT ("member_id", "module", "action_id") DO NOTHING;
