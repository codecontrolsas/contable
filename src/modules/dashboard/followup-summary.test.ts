import { describe, expect, it } from 'vitest';
import type { CommitmentRow, FollowupOverview } from '@/shared/lib/followup/queries.server';
import { summarizeFollowup } from './followup-summary';

const row = (id: string): CommitmentRow => ({
  id,
  description: id,
  party: 'US',
  dueDate: '2026-12-23',
  sequenceTag: null,
  target: { kind: 'lead', id: 'l-' + id, name: 'Lead ' + id },
});

const overview = (o: Partial<FollowupOverview>): FollowupOverview => ({
  overdue: [],
  today: [],
  upcoming: [],
  waitingOnThem: [],
  emailsToSend: [],
  emailsNoReply: [],
  leadsWithoutNextStep: [],
  stalledOpportunities: [],
  quotesNoReply: [],
  quotesExpiring: [],
  subscriptionsDue: [],
  ...o,
});

describe('summarizeFollowup', () => {
  it('con 4 vencidos y 3 de hoy, top tiene 5 elementos y los 4 vencidos van primero', () => {
    const s = summarizeFollowup(
      overview({
        overdue: ['o1', 'o2', 'o3', 'o4'].map(row),
        today: ['t1', 't2', 't3'].map(row),
      })
    );
    expect(s.overdue).toBe(4);
    expect(s.today).toBe(3);
    expect(s.top.map((c) => c.id)).toEqual(['o1', 'o2', 'o3', 'o4', 't1']);
  });

  it('cuenta las oportunidades trabadas', () => {
    const s = summarizeFollowup(overview({ stalledOpportunities: [{}, {}] as FollowupOverview['stalledOpportunities'] }));
    expect(s.stalled).toBe(2);
  });

  it('sin permiso de oportunidades el contador de trabadas es null', () => {
    const o = overview({ stalledOpportunities: [{}, {}] as FollowupOverview['stalledOpportunities'] });
    expect(summarizeFollowup(o, false).stalled).toBeNull();
    expect(summarizeFollowup(o, true).stalled).toBe(2);
  });

  it('cuenta los correos por enviar', () => {
    const s = summarizeFollowup(overview({ emailsToSend: [{} as FollowupOverview['emailsToSend'][number]] }));
    expect(s.emailsToSend).toBe(1);
    expect(s.top).toEqual([]);
  });
});
