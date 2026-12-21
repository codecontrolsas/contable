/**
 * Borra los datos de negocio de la empresa demo, conservando usuarios, membresías,
 * roles y permisos. Desactiva temporalmente las FK (session_replication_role = replica)
 * y después limpia huérfanos siguiendo el grafo de claves foráneas.
 * SOLO para bases locales de desarrollo.
 */
import pg from 'pg';

/** Tablas con company_id que NO se borran (configuración de acceso a la empresa) */
const KEEP_TABLES = new Set([
  'companies',
  'company_members',
  'company_roles',
  'company_role_permissions',
  'company_member_permissions',
  'company_invitations',
  'user_preferences',
  'permission_audit_logs',
  'arca_credentials',
  '_prisma_migrations',
]);

export async function resetCompanyData(connectionString: string, companyId: string) {
  const pool = new pg.Pool({ connectionString });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");

    const { rows: companyTables } = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'company_id'`
    );
    let deleted = 0;
    for (const { table_name } of companyTables) {
      if (KEEP_TABLES.has(table_name)) continue;
      const res = await client.query(`DELETE FROM "${table_name}" WHERE company_id = $1`, [companyId]);
      deleted += res.rowCount ?? 0;
    }

    // Huérfanos: filas que apuntan a filas borradas (líneas, cuotas, historiales, etc.)
    const { rows: fks } = await client.query<{
      child: string;
      col: string;
      parent: string;
      pcol: string;
      deltype: string;
      nullable: string;
    }>(`
      SELECT c.conrelid::regclass::text AS child, a.attname AS col,
             c.confrelid::regclass::text AS parent, pa.attname AS pcol,
             c.confdeltype AS deltype, cols.is_nullable AS nullable
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
      JOIN information_schema.columns cols
        ON cols.table_schema = 'public' AND cols.table_name = c.conrelid::regclass::text AND cols.column_name = a.attname
      WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND c.connamespace = 'public'::regnamespace
    `);

    for (let pass = 0; pass < 20; pass++) {
      let changed = 0;
      for (const fk of fks) {
        const child = fk.child.replace(/"/g, '');
        if (KEEP_TABLES.has(child)) continue;
        const orphan = `"${fk.col}" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${fk.parent} p WHERE p."${fk.pcol}" = ${fk.child}."${fk.col}")`;
        const sql =
          fk.deltype === 'n' && fk.nullable === 'YES'
            ? `UPDATE ${fk.child} SET "${fk.col}" = NULL WHERE ${orphan}`
            : `DELETE FROM ${fk.child} WHERE ${orphan}`;
        const res = await client.query(sql);
        changed += res.rowCount ?? 0;
      }
      deleted += changed;
      if (changed === 0) break;
    }

    await client.query('COMMIT');
    return deleted;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
