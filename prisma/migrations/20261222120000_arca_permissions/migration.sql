-- Permiso nuevo "commercial.arca" (configuración de factura electrónica). Se copia a quienes
-- ya gestionan Puntos de Venta, con las mismas acciones. Los owners lo tienen siempre.
-- Solo inserta; no borra permisos existentes.

INSERT INTO "company_role_permissions" ("role_id", "module", "action_id")
SELECT "role_id", 'commercial.arca', "action_id"
FROM "company_role_permissions"
WHERE "module" = 'commercial.points-of-sale'
ON CONFLICT ("role_id", "module", "action_id") DO NOTHING;

INSERT INTO "company_member_permissions" ("member_id", "module", "action_id", "is_granted", "assigned_by")
SELECT "member_id", 'commercial.arca', "action_id", "is_granted", "assigned_by"
FROM "company_member_permissions"
WHERE "module" = 'commercial.points-of-sale'
ON CONFLICT ("member_id", "module", "action_id") DO NOTHING;
