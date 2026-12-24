import 'server-only';

import type { CrmSystemEvent } from '@/generated/prisma/client';
import type { FollowupDb } from './types';

export type RecordCrmEventInput = {
  companyId: string;
  leadId?: string | null;
  contractorId?: string | null;
  event: CrmSystemEvent;
  summary: string;
  quoteId?: string | null;
  emailId?: string | null;
  opportunityId?: string | null;
  createdBy: string;
};

/**
 * Registra un evento automático en el historial del lead o cliente.
 * Si no hay ni lead ni cliente (p. ej. un presupuesto sin destinatario) no hace nada.
 */
export async function recordCrmEvent(db: FollowupDb, input: RecordCrmEventInput): Promise<void> {
  if (!input.leadId && !input.contractorId) return;
  await db.crmActivity.create({
    data: {
      companyId: input.companyId,
      leadId: input.leadId ?? null,
      contractorId: input.contractorId ?? null,
      type: 'SYSTEM',
      systemEvent: input.event,
      summary: input.summary,
      quoteId: input.quoteId ?? null,
      emailId: input.emailId ?? null,
      opportunityId: input.opportunityId ?? null,
      occurredAt: new Date(),
      createdBy: input.createdBy,
    },
  });
}
