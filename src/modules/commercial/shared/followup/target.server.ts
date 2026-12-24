import 'server-only';

import { UserFacingError } from '@/shared/utils/action-result';
import type { FollowupDb, FollowupTarget } from './types';

/** Resuelve los ids de lead y cliente de un destino, verificando que sea de la empresa. */
export async function resolveTargetIds(
  db: FollowupDb,
  companyId: string,
  target: FollowupTarget
): Promise<{ leadId: string | null; contractorId: string | null }> {
  if (target.kind === 'lead') {
    const lead = await db.lead.findFirst({
      where: { id: target.id, companyId },
      select: { id: true, convertedToClientId: true },
    });
    if (!lead) throw new UserFacingError('Lead no encontrado');
    return { leadId: lead.id, contractorId: lead.convertedToClientId };
  }
  const contractor = await db.contractor.findFirst({
    where: { id: target.id, companyId },
    select: { id: true },
  });
  if (!contractor) throw new UserFacingError('Cliente no encontrado');
  return { leadId: null, contractorId: contractor.id };
}

/** Filtro de Prisma para las entidades de seguimiento de un destino. */
export function targetWhere(target: FollowupTarget): { leadId: string } | { contractorId: string } {
  return target.kind === 'lead' ? { leadId: target.id } : { contractorId: target.id };
}
