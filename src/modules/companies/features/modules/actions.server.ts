'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import {
  getAvailableModules,
  resolveModuleDependencies,
  type ActivatableModule,
} from '@/shared/lib/modules';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { revalidatePath } from 'next/cache';

export async function getCompanyActiveModules() {
  await checkPermission('company.general.users', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();

  const company = await prisma.company.findUnique({
    where: { id: companyId! },
    select: { activeModules: true },
  });

  return company?.activeModules ?? [];
}

export async function updateCompanyModules(modules: string[]) {
  await checkPermission('company.general.users', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();

  // Validate all modules are valid
  // Valida contra los módulos disponibles (excluye los apagados a nivel sistema)
  const availableModules = getAvailableModules();
  const validModules = modules.filter((m) =>
    availableModules.includes(m as ActivatableModule)
  ) as ActivatableModule[];

  // Resolve dependencies
  const resolved = resolveModuleDependencies(validModules);

  await prisma.company.update({
    where: { id: companyId! },
    data: { activeModules: resolved },
  });

  logger.info('Company modules updated', { data: { companyId, modules: resolved } });
  revalidatePath('/dashboard');
  return { success: true, activeModules: resolved };
}
