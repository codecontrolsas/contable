BEGIN;

-- CreateEnum
CREATE TYPE "crm_sequence_trigger" AS ENUM ('MANUAL', 'QUOTE_SENT', 'LEAD_CREATED', 'RENEWAL');

-- CreateEnum
CREATE TYPE "crm_sequence_action" AS ENUM ('CALL', 'WHATSAPP', 'EMAIL', 'MEETING', 'REMINDER');

-- CreateEnum
CREATE TYPE "crm_sequence_run_status" AS ENUM ('ACTIVE', 'COMPLETED', 'STOPPED');

-- CreateEnum
CREATE TYPE "crm_sequence_stop_reason" AS ENUM ('MANUAL', 'OPPORTUNITY_CLOSED', 'QUOTE_CLOSED', 'LEAD_REJECTED', 'LEAD_CONVERTED', 'SUBSCRIPTION_CLOSED', 'SEQUENCE_DELETED');

-- CreateEnum
CREATE TYPE "crm_subscription_status" AS ENUM ('ACTIVE', 'NOT_RENEWED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "crm_system_event" ADD VALUE 'SEQUENCE_STARTED';
ALTER TYPE "crm_system_event" ADD VALUE 'SEQUENCE_COMPLETED';
ALTER TYPE "crm_system_event" ADD VALUE 'SEQUENCE_STOPPED';
ALTER TYPE "crm_system_event" ADD VALUE 'SUBSCRIPTION_RENEWED';
ALTER TYPE "crm_system_event" ADD VALUE 'SUBSCRIPTION_NOT_RENEWED';

-- AlterTable
ALTER TABLE "crm_opportunities" ADD COLUMN     "renewal_of_end_date" DATE,
ADD COLUMN     "subscription_id" UUID;

-- AlterTable
ALTER TABLE "crm_commitments" ADD COLUMN     "sequence_run_id" UUID,
ADD COLUMN     "sequence_step" INTEGER;

-- CreateTable
CREATE TABLE "crm_sequences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "trigger" "crm_sequence_trigger" NOT NULL,
    "auto_start" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "company_id" UUID NOT NULL,

    CONSTRAINT "crm_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_sequence_steps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order" INTEGER NOT NULL,
    "action" "crm_sequence_action" NOT NULL,
    "description" TEXT NOT NULL,
    "offset_days" INTEGER NOT NULL,
    "sequence_id" UUID NOT NULL,

    CONSTRAINT "crm_sequence_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_sequence_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "status" "crm_sequence_run_status" NOT NULL DEFAULT 'ACTIVE',
    "stop_reason" "crm_sequence_stop_reason",
    "current_step" INTEGER NOT NULL DEFAULT 1,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL,
    "sequence_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "lead_id" UUID,
    "contractor_id" UUID,
    "opportunity_id" UUID,
    "quote_id" UUID,
    "subscription_id" UUID,

    CONSTRAINT "crm_sequence_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "currency" NOT NULL DEFAULT 'ARS',
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "crm_subscription_status" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "contractor_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,

    CONSTRAINT "crm_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_sequences_company_id_trigger_idx" ON "crm_sequences"("company_id", "trigger");

-- CreateIndex
CREATE UNIQUE INDEX "crm_sequence_steps_sequence_id_order_key" ON "crm_sequence_steps"("sequence_id", "order");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_company_id_status_idx" ON "crm_sequence_runs"("company_id", "status");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_sequence_id_idx" ON "crm_sequence_runs"("sequence_id");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_lead_id_idx" ON "crm_sequence_runs"("lead_id");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_contractor_id_idx" ON "crm_sequence_runs"("contractor_id");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_opportunity_id_idx" ON "crm_sequence_runs"("opportunity_id");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_quote_id_idx" ON "crm_sequence_runs"("quote_id");

-- CreateIndex
CREATE INDEX "crm_sequence_runs_subscription_id_idx" ON "crm_sequence_runs"("subscription_id");

-- CreateIndex
CREATE INDEX "crm_subscriptions_company_id_status_end_date_idx" ON "crm_subscriptions"("company_id", "status", "end_date");

-- CreateIndex
CREATE INDEX "crm_subscriptions_contractor_id_idx" ON "crm_subscriptions"("contractor_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_opportunities_subscription_id_renewal_of_end_date_key" ON "crm_opportunities"("subscription_id", "renewal_of_end_date");

-- CreateIndex
CREATE INDEX "crm_commitments_sequence_run_id_idx" ON "crm_commitments"("sequence_run_id");

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "crm_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_commitments" ADD CONSTRAINT "crm_commitments_sequence_run_id_fkey" FOREIGN KEY ("sequence_run_id") REFERENCES "crm_sequence_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequences" ADD CONSTRAINT "crm_sequences_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_steps" ADD CONSTRAINT "crm_sequence_steps_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "crm_sequences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "crm_sequences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sequence_runs" ADD CONSTRAINT "crm_sequence_runs_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "crm_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_subscriptions" ADD CONSTRAINT "crm_subscriptions_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "contractors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_subscriptions" ADD CONSTRAINT "crm_subscriptions_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Permisos nuevos. Solo inserta; no borra permisos. Los owners los tienen siempre.
-- "commercial.crm-reports" (Reportes Comerciales) se copia de "commercial.opportunities" (solo se usa view).
-- "commercial.subscriptions" (Abonos) se copia de "commercial.clients".

INSERT INTO "company_role_permissions" ("role_id", "module", "action_id")
SELECT "role_id", 'commercial.crm-reports', "action_id"
FROM "company_role_permissions"
WHERE "module" = 'commercial.opportunities'
ON CONFLICT ("role_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_member_permissions" ("member_id", "module", "action_id", "is_granted", "assigned_by")
SELECT "member_id", 'commercial.crm-reports', "action_id", "is_granted", "assigned_by"
FROM "company_member_permissions"
WHERE "module" = 'commercial.opportunities'
ON CONFLICT ("member_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_role_permissions" ("role_id", "module", "action_id")
SELECT "role_id", 'commercial.subscriptions', "action_id"
FROM "company_role_permissions"
WHERE "module" = 'commercial.clients'
ON CONFLICT ("role_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_member_permissions" ("member_id", "module", "action_id", "is_granted", "assigned_by")
SELECT "member_id", 'commercial.subscriptions', "action_id", "is_granted", "assigned_by"
FROM "company_member_permissions"
WHERE "module" = 'commercial.clients'
ON CONFLICT ("member_id", "module", "action_id") DO NOTHING;

-- Secuencias de entrada por empresa (replican DEFAULT_SEQUENCES de src/shared/lib/followup/sequence-defaults.ts).
INSERT INTO "crm_sequences" ("name", "trigger", "auto_start", "is_active", "created_by", "updated_at", "company_id")
SELECT s."name", s."trigger"::"crm_sequence_trigger", s."auto_start", true, '', CURRENT_TIMESTAMP, c."id"
FROM "companies" c
CROSS JOIN (VALUES
  ('Presupuesto enviado', 'QUOTE_SENT', true),
  ('Lead nuevo', 'LEAD_CREATED', false),
  ('Renovación de abono', 'RENEWAL', true)
) AS s("name", "trigger", "auto_start");

INSERT INTO "crm_sequence_steps" ("sequence_id", "order", "action", "description", "offset_days")
SELECT q."id", st."order", st."action"::"crm_sequence_action", st."description", st."offset_days"
FROM "crm_sequences" q
JOIN (VALUES
  ('Presupuesto enviado', 1, 'CALL', 'Confirmar que recibió el presupuesto', 3),
  ('Presupuesto enviado', 2, 'WHATSAPP', 'Consultar si tiene dudas', 4),
  ('Presupuesto enviado', 3, 'CALL', 'Cerrar o conocer el motivo', 7),
  ('Lead nuevo', 1, 'CALL', 'Llamada de presentación', 0),
  ('Lead nuevo', 2, 'EMAIL', 'Enviar información', 2),
  ('Lead nuevo', 3, 'CALL', 'Llamar para seguir', 5),
  ('Renovación de abono', 1, 'REMINDER', 'Avisar al cliente que se acerca la renovación', 30),
  ('Renovación de abono', 2, 'EMAIL', 'Enviar propuesta/presupuesto con el nuevo precio', 15),
  ('Renovación de abono', 3, 'CALL', 'Confirmar la renovación', 5)
) AS st("name", "order", "action", "description", "offset_days") ON st."name" = q."name"
WHERE q."created_by" = '';

COMMIT;
