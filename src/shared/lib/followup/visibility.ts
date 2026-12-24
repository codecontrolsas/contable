import type { Prisma } from '@/generated/prisma/client';
import { ACTIVE_LEAD_STATUSES } from './constants';

/**
 * Qué pendientes se muestran en Seguimiento y en el widget: los de clientes (los leads convertidos
 * ya tienen contractorId) y los de leads activos. Los de leads rechazados, inactivos o eliminados
 * se ocultan sin modificarse: si el lead vuelve, reaparecen.
 */
export function visibleFollowupWhere(): Prisma.CrmCommitmentWhereInput & Prisma.CrmEmailWhereInput {
  return {
    OR: [
      { contractorId: { not: null } },
      { lead: { isActive: true, status: { in: ACTIVE_LEAD_STATUSES } } },
    ],
  };
}
