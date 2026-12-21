/**
 * Seed de DEMO: borra y vuelve a cargar datos de prueba coherentes en la empresa demo.
 *
 *   npm run db:seed:demo
 *
 * - Sólo corre contra bases locales (localhost) salvo SEED_DEMO_ALLOW_REMOTE=1.
 * - Empresa: DEMO_COMPANY_ID o la primera empresa existente (crearla antes con npm run db:seed).
 * - Conserva usuarios, membresías, roles y permisos; todo lo demás de la empresa se regenera.
 */
import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client';
import { seedAccounting } from './seed-demo/accounting';
import { seedBase } from './seed-demo/base';
import { type DemoContext, d, emptyRefs, makePostEntry } from './seed-demo/context';
import { seedMasters } from './seed-demo/masters';
import { seedPurchases } from './seed-demo/purchases';
import { resetCompanyData } from './seed-demo/reset';
import { seedSales } from './seed-demo/sales';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está definida');
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1'].includes(host) && process.env.SEED_DEMO_ALLOW_REMOTE !== '1') {
    throw new Error(`Seed de demo bloqueado: DATABASE_URL apunta a "${host}" (sólo bases locales)`);
  }

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const company = process.env.DEMO_COMPANY_ID
      ? await db.company.findUnique({ where: { id: process.env.DEMO_COMPANY_ID }, select: { id: true, name: true } })
      : await db.company.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true, name: true } });
    if (!company) throw new Error('No hay empresa: correr primero npm run db:seed');

    const owner = await db.companyMember.findFirst({
      where: { companyId: company.id, isActive: true },
      orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
      select: { userId: true },
    });
    if (!owner) throw new Error('La empresa no tiene miembros activos');

    console.log(`→ Empresa: ${company.name} (${company.id})`);
    const deleted = await resetCompanyData(url, company.id);
    console.log(`→ Datos anteriores borrados: ${deleted} filas`);

    const base: Omit<DemoContext, 'postEntry'> = {
      db,
      companyId: company.id,
      userId: owner.userId,
      today: d('2026-12-21'),
      accounts: {},
      costCenters: {},
      fiscalYears: [],
      periods: {},
      refs: emptyRefs(),
    };
    const ctx: DemoContext = { ...base, postEntry: makePostEntry(base, 1) };

    const steps: [string, (c: DemoContext) => Promise<void>][] = [
      ['Base contable', seedBase],
      ['Maestros', seedMasters],
      ['Ventas', seedSales],
      ['Compras y tesorería', seedPurchases],
      ['Contabilidad y bienes de uso', seedAccounting],
    ];
    const only = process.env.SEED_DEMO_STEPS?.split(',').map((s) => s.trim());
    const keys = ['base', 'masters', 'sales', 'purchases', 'accounting'];
    for (const [i, [name, step]] of steps.entries()) {
      if (only && !only.includes(keys[i])) continue;
      const t = Date.now();
      await step(ctx);
      console.log(`✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
    }
    console.log('✓ Seed de demo completo');
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
