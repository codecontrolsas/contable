import type { Prisma } from '@/generated/prisma/client';
import { ACTIVE_LEAD_STATUSES } from '@/shared/lib/followup';

/**
 * Condición del facet "Seguimiento" de la tabla de leads.
 * 'overdue': con un compromiso nuestro pendiente y vencido. 'none': lead activo sin compromiso nuestro pendiente.
 * Si vienen los dos, alcanza con cumplir cualquiera.
 */
export function buildFollowupFilterWhere(values: string[], todayDate: Date): Prisma.LeadWhereInput {
  const conditions: Prisma.LeadWhereInput[] = [];
  if (values.includes('overdue')) {
    conditions.push({
      crmCommitments: { some: { status: 'PENDING', party: 'US', dueDate: { lt: todayDate } } },
    });
  }
  if (values.includes('none')) {
    conditions.push({
      status: { in: ACTIVE_LEAD_STATUSES },
      crmCommitments: { none: { status: 'PENDING', party: 'US' } },
    });
  }
  if (conditions.length === 0) return {};
  return conditions.length === 1 ? conditions[0] : { OR: conditions };
}
