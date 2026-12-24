import 'server-only';

import type { Prisma } from '@/generated/prisma/client';
import { stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { recordCrmEvent } from './events.server';

/**
 * Al convertir un lead en cliente, pasa todo su seguimiento (actividades, compromisos,
 * correos, presupuestos, oportunidades y contactos) al cliente. Los registros conservan el leadId
 * para mantener el origen. Los contactos se mueven conservando isPrimary.
 */
export async function transferLeadFollowupToClient(
  tx: Prisma.TransactionClient,
  input: { companyId: string; leadId: string; contractorId: string; createdBy: string }
): Promise<void> {
  const { companyId, leadId, contractorId, createdBy } = input;
  const where = { companyId, leadId };
  const data = { contractorId };

  await tx.crmActivity.updateMany({ where, data });
  await tx.crmCommitment.updateMany({ where, data });
  await tx.crmEmail.updateMany({ where, data });
  await tx.quote.updateMany({ where, data });
  await tx.crmOpportunity.updateMany({ where, data });
  await tx.contact.updateMany({ where: { leadId }, data: { leadId: null, contractorId } });

  // La secuencia de lead nuevo termina con la conversión; el resto de los runs pasa al cliente
  await stopSequenceRuns(tx, { companyId, where: { leadId, trigger: 'LEAD_CREATED' }, reason: 'LEAD_CONVERTED', createdBy });
  await tx.crmSequenceRun.updateMany({ where: { companyId, leadId, status: 'ACTIVE' }, data });

  await recordCrmEvent(tx, {
    companyId,
    leadId,
    contractorId,
    event: 'LEAD_CONVERTED',
    summary: 'Convertido a cliente',
    createdBy,
  });
}
