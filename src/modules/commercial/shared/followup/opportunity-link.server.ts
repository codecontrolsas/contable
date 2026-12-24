import 'server-only';

import { UserFacingError } from '@/shared/utils/action-result';
import { opportunityStageLabels } from '@/shared/utils/mappers';
import { recordCrmEvent } from './events.server';
import type { FollowupDb } from './types';

/** Verifica que la oportunidad sea de la empresa y del mismo lead o cliente que la entidad que la referencia. */
export async function assertOpportunityOwner(
  db: FollowupDb,
  input: {
    companyId: string;
    opportunityId: string;
    leadId?: string | null;
    contractorId?: string | null;
  }
): Promise<void> {
  const opportunity = await db.crmOpportunity.findFirst({
    where: { id: input.opportunityId, companyId: input.companyId },
    select: { leadId: true, contractorId: true },
  });
  const sameLead = !!input.leadId && opportunity?.leadId === input.leadId;
  const sameClient = !!input.contractorId && opportunity?.contractorId === input.contractorId;
  if (!opportunity || (!sameLead && !sameClient))
    throw new UserFacingError('La oportunidad no es de esta empresa');
}

/**
 * Al enviar un presupuesto, una oportunidad en Contacto pasa a Presupuesto enviado.
 * Nunca retrocede una etapa más avanzada. Devuelve si avanzó.
 */
export async function advanceOnQuoteSent(
  db: FollowupDb,
  input: { companyId: string; opportunityId: string; createdBy: string }
): Promise<boolean> {
  const { count } = await db.crmOpportunity.updateMany({
    where: { id: input.opportunityId, companyId: input.companyId, stage: 'CONTACT' },
    data: { stage: 'QUOTE_SENT', stageChangedAt: new Date() },
  });
  if (count !== 1) return false;
  const opportunity = await db.crmOpportunity.findFirst({
    where: { id: input.opportunityId, companyId: input.companyId },
    select: { name: true, leadId: true, contractorId: true },
  });
  if (!opportunity) return true;
  await recordCrmEvent(db, {
    companyId: input.companyId,
    leadId: opportunity.leadId,
    contractorId: opportunity.contractorId,
    opportunityId: input.opportunityId,
    event: 'OPPORTUNITY_STAGE_CHANGED',
    summary: `${opportunity.name}: ${opportunityStageLabels.CONTACT} → ${opportunityStageLabels.QUOTE_SENT}`,
    createdBy: input.createdBy,
  });
  return true;
}
