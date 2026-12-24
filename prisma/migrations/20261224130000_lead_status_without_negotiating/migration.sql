-- Los leads activos en NEGOTIATING pasan a tener una oportunidad en etapa NEGOCIACION
-- con todo su historial; luego el estado desaparece del enum.

BEGIN;

-- 1. Una oportunidad por cada lead activo en negociación
INSERT INTO "crm_opportunities" ("id", "name", "stage", "lead_id", "contractor_id", "company_id", "created_by", "stage_changed_at", "created_at", "updated_at")
SELECT
    gen_random_uuid(),
    'Negocio con ' || l."name",
    'NEGOTIATION',
    l."id",
    l."converted_to_client_id",
    l."company_id",
    '',
    COALESCE((SELECT max(a."occurred_at") FROM "crm_activities" a WHERE a."lead_id" = l."id"), l."updated_at"),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "leads" l
WHERE l."status" = 'NEGOTIATING' AND l."is_active";

-- 2. Vincular el historial del lead a su oportunidad
UPDATE "crm_activities" x SET "opportunity_id" = o."id"
FROM "crm_opportunities" o JOIN "leads" l ON l."id" = o."lead_id"
WHERE x."lead_id" = l."id" AND l."status" = 'NEGOTIATING' AND l."is_active" AND o."stage" = 'NEGOTIATION';

UPDATE "crm_commitments" x SET "opportunity_id" = o."id"
FROM "crm_opportunities" o JOIN "leads" l ON l."id" = o."lead_id"
WHERE x."lead_id" = l."id" AND l."status" = 'NEGOTIATING' AND l."is_active" AND o."stage" = 'NEGOTIATION';

UPDATE "crm_emails" x SET "opportunity_id" = o."id"
FROM "crm_opportunities" o JOIN "leads" l ON l."id" = o."lead_id"
WHERE x."lead_id" = l."id" AND l."status" = 'NEGOTIATING' AND l."is_active" AND o."stage" = 'NEGOTIATION';

UPDATE "quotes" x SET "opportunity_id" = o."id"
FROM "crm_opportunities" o JOIN "leads" l ON l."id" = o."lead_id"
WHERE x."lead_id" = l."id" AND l."status" = 'NEGOTIATING' AND l."is_active" AND o."stage" = 'NEGOTIATION'
  AND x."status" IN ('DRAFT', 'SENT', 'ACCEPTED', 'COMPLETED');

-- 3. Los leads en negociación (activos e inactivos) vuelven a Contactado
UPDATE "leads" SET "status" = 'CONTACTED' WHERE "status" = 'NEGOTIATING';

-- 4. AlterEnum: quitar NEGOTIATING
CREATE TYPE "lead_status_new" AS ENUM ('NEW', 'CONTACTED', 'CONVERTED', 'REJECTED', 'INACTIVE');
ALTER TABLE "public"."leads" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "leads" ALTER COLUMN "status" TYPE "lead_status_new" USING ("status"::text::"lead_status_new");
ALTER TYPE "lead_status" RENAME TO "lead_status_old";
ALTER TYPE "lead_status_new" RENAME TO "lead_status";
DROP TYPE "public"."lead_status_old";
ALTER TABLE "leads" ALTER COLUMN "status" SET DEFAULT 'NEW';
COMMIT;
