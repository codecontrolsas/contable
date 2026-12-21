-- Bienes de uso pasa de Equipos (permiso "equipment", ahora apagado) a Contabilidad
-- (permiso "accounting.fixed-assets"). Copia los permisos existentes para que quien
-- gestionaba amortizaciones desde Equipos lo siga haciendo desde Contabilidad.
-- Solo inserta; no borra los permisos "equipment".

INSERT INTO "company_role_permissions" ("role_id", "module", "action_id")
SELECT "role_id", 'accounting.fixed-assets', "action_id"
FROM "company_role_permissions"
WHERE "module" = 'equipment'
ON CONFLICT ("role_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_member_permissions" ("member_id", "module", "action_id", "is_granted", "assigned_by")
SELECT "member_id", 'accounting.fixed-assets', "action_id", "is_granted", "assigned_by"
FROM "company_member_permissions"
WHERE "module" = 'equipment'
ON CONFLICT ("member_id", "module", "action_id") DO NOTHING;
