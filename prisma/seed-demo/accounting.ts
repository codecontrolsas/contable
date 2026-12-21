/**
 * Contabilidad: asientos manuales, presupuestos, recurrentes, índices, bienes de uso y documentos de empresa.
 */
import { seedAccountingConfig } from './accounting-config';
import { seedCompanyDocuments } from './accounting-documents';
import { manualEntryTasks } from './accounting-entries';
import { fixedAssetTasks } from './accounting-fixed-assets';
import type { DemoContext } from './context';

export async function seedAccounting(ctx: DemoContext) {
  // Los asientos se ejecutan por fecha para que la numeración quede cronológica
  const tasks = [...manualEntryTasks(ctx), ...(await fixedAssetTasks(ctx))];
  tasks.sort((a, b) => a.date.localeCompare(b.date));
  for (const task of tasks) await task.run();

  await seedAccountingConfig(ctx);
  await seedCompanyDocuments(ctx);
}
