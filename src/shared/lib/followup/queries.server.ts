import 'server-only';

import type { CrmEmailStatus, LeadStatus, CrmCommitmentParty } from '@/generated/prisma/enums';
import { prisma } from '@/shared/lib/prisma';
import { ACTIVE_LEAD_STATUSES, NO_REPLY_AFTER_DAYS } from './constants';
import { addDaysKey, classifyDue, dateFromKey, dateKey, todayKey } from './dates';
import { visibleFollowupWhere } from './visibility';

export type FollowupTargetRef = { kind: 'lead' | 'client'; id: string; name: string };

export type CommitmentRow = {
  id: string;
  description: string;
  party: CrmCommitmentParty;
  /** 'YYYY-MM-DD' */
  dueDate: string;
  target: FollowupTargetRef;
};

export type EmailRow = {
  id: string;
  subject: string;
  toEmail: string | null;
  body: string;
  status: CrmEmailStatus;
  /** 'YYYY-MM-DD' */
  sendOn: string | null;
  sentAt: Date | null;
  target: FollowupTargetRef;
};

export type LeadRow = { id: string; name: string; status: LeadStatus; lastContactAt: Date | null };

export type FollowupOverview = {
  overdue: CommitmentRow[];
  today: CommitmentRow[];
  upcoming: CommitmentRow[];
  waitingOnThem: CommitmentRow[];
  emailsToSend: EmailRow[];
  emailsNoReply: EmailRow[];
  leadsWithoutNextStep: LeadRow[];
};

type Owner = { lead: { id: string; name: string } | null; contractor: { id: string; name: string } | null };

const ownerSelect = {
  lead: { select: { id: true, name: true } },
  contractor: { select: { id: true, name: true } },
} as const;

const toTarget = ({ lead, contractor }: Owner): FollowupTargetRef =>
  contractor
    ? { kind: 'client', id: contractor.id, name: contractor.name }
    : { kind: 'lead', id: lead?.id ?? '', name: lead?.name ?? '' };

/**
 * Todo lo pendiente de la empresa, en una consulta por sección. Los compromisos se traen una sola vez
 * y se reparten en JS. Respeta visibleFollowupWhere (leads rechazados, inactivos o eliminados no aparecen).
 */
export async function getFollowupOverview(companyId: string, today: string = todayKey()): Promise<FollowupOverview> {
  const visible = visibleFollowupWhere();
  // Todo SENT con más de NO_REPLY_AFTER_DAYS días queda antes de este corte (cota laxa; el filtro fino es por día argentino)
  const sentCutoff = dateFromKey(addDaysKey(today, -NO_REPLY_AFTER_DAYS + 1));

  const [commitments, emails, leads] = await Promise.all([
    prisma.crmCommitment.findMany({
      where: { companyId, status: 'PENDING', AND: [visible] },
      select: { id: true, description: true, party: true, dueDate: true, ...ownerSelect },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.crmEmail.findMany({
      where: {
        companyId,
        AND: [visible],
        OR: [{ status: 'PENDING' }, { status: 'SENT', sentAt: { lt: sentCutoff } }],
      },
      select: {
        id: true, subject: true, toEmail: true, body: true, status: true, sendOn: true, sentAt: true,
        createdAt: true, ...ownerSelect,
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.lead.findMany({
      where: {
        companyId,
        isActive: true,
        status: { in: ACTIVE_LEAD_STATUSES },
        crmCommitments: { none: { status: 'PENDING', party: 'US' } },
      },
      select: {
        id: true, name: true, status: true,
        crmActivities: { where: { type: { not: 'SYSTEM' } }, orderBy: { occurredAt: 'desc' }, take: 1, select: { occurredAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const overview: FollowupOverview = {
    overdue: [], today: [], upcoming: [], waitingOnThem: [], emailsToSend: [], emailsNoReply: [], leadsWithoutNextStep: [],
  };

  for (const c of commitments) {
    const row: CommitmentRow = {
      id: c.id, description: c.description, party: c.party, dueDate: dateKey(c.dueDate), target: toTarget(c),
    };
    if (c.party === 'THEM') {
      overview.waitingOnThem.push(row);
      continue;
    }
    const bucket = classifyDue(row.dueDate, today);
    if (bucket !== 'later') overview[bucket].push(row);
  }

  const noReplyBefore = addDaysKey(today, -NO_REPLY_AFTER_DAYS);
  for (const e of emails) {
    const row: EmailRow = {
      id: e.id, subject: e.subject, toEmail: e.toEmail, body: e.body, status: e.status,
      sendOn: e.sendOn ? dateKey(e.sendOn) : null, sentAt: e.sentAt, target: toTarget(e),
    };
    if (e.status === 'PENDING') overview.emailsToSend.push(row);
    else if (e.status === 'SENT' && e.sentAt && todayKey(e.sentAt) < noReplyBefore) overview.emailsNoReply.push(row);
  }
  // Los que ya tocaba enviar (sendOn vencido o de hoy) primero, por fecha; el resto después
  const dueNow = (e: EmailRow) => e.sendOn !== null && e.sendOn <= today;
  const due = overview.emailsToSend.filter(dueNow).sort((a, b) => (a.sendOn ?? '').localeCompare(b.sendOn ?? ''));
  overview.emailsToSend = [...due, ...overview.emailsToSend.filter((e) => !dueNow(e))];

  overview.leadsWithoutNextStep = leads.map((l) => ({
    id: l.id, name: l.name, status: l.status, lastContactAt: l.crmActivities[0]?.occurredAt ?? null,
  }));
  return overview;
}
