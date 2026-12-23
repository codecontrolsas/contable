import 'server-only';

import { prisma } from '@/shared/lib/prisma';

/** ¿La empresa tiene una credencial de ARCA activa y con certificado cargado? */
export async function hasActiveArcaCredential(companyId: string): Promise<boolean> {
  const count = await prisma.arcaCredential.count({
    where: { companyId, isActive: true, certificate: { not: null } },
  });
  return count > 0;
}
