import type { CrmCommitmentParty, CrmCommitmentStatus, LeadStatus } from '@/generated/prisma/enums';
import { ACTIVE_LEAD_STATUSES } from './constants';

export type NextStepCandidate = {
  party: CrmCommitmentParty;
  status: CrmCommitmentStatus;
  dueDate: Date;
};

/** El compromiso nuestro (US) pendiente con la fecha más temprana. */
export function pickNextStep<T extends NextStepCandidate>(items: T[]): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.party !== 'US' || item.status !== 'PENDING') continue;
    if (!best || item.dueDate.getTime() < best.dueDate.getTime()) best = item;
  }
  return best;
}

/** Un lead activo sin próximo paso necesita que se le cargue uno. */
export function needsNextStep(leadStatus: LeadStatus, nextStep: unknown | null): boolean {
  return ACTIVE_LEAD_STATUSES.includes(leadStatus) && !nextStep;
}
