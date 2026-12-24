import { DASHBOARD_TOP_ITEMS } from '@/shared/lib/followup/constants';
import type { CommitmentRow, FollowupOverview } from '@/shared/lib/followup/queries.server';

export type FollowupSummary = {
  overdue: number;
  today: number;
  emailsToSend: number;
  /** Oportunidades abiertas trabadas */
  stalled: number;
  top: CommitmentRow[];
};

/** Contadores del widget y los primeros compromisos a atender: vencidos primero, después los de hoy. */
export function summarizeFollowup(o: FollowupOverview): FollowupSummary {
  return {
    overdue: o.overdue.length,
    today: o.today.length,
    emailsToSend: o.emailsToSend.length,
    stalled: o.stalledOpportunities.length,
    top: [...o.overdue, ...o.today].slice(0, DASHBOARD_TOP_ITEMS),
  };
}
