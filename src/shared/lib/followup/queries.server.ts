import 'server-only';

import type { Prisma } from '@/generated/prisma/client';
import type { CrmEmailStatus, Currency, LeadStatus, CrmCommitmentParty, QuoteStatus } from '@/generated/prisma/enums';
import { prisma } from '@/shared/lib/prisma';
import {
  ACTIVE_LEAD_STATUSES,
  NO_REPLY_AFTER_DAYS,
  QUOTE_EXPIRING_DAYS,
  QUOTE_NO_REPLY_DAYS,
  RENEWAL_NOTICE_DAYS,
} from './constants';
import { addDaysKey, classifyDue, dateFromKey, dateKey, todayKey } from './dates';
import { getOpportunityBoard, type OpportunityCard } from './opportunities.server';
import { commitmentSequenceSelect, commitmentSequenceTag } from './sequence-tag';
import { visibleFollowupWhere } from './visibility';

export type FollowupTargetRef = { kind: 'lead' | 'client'; id: string; name: string };

export type CommitmentRow = {
  id: string;
  description: string;
  party: CrmCommitmentParty;
  /** 'YYYY-MM-DD' */
  dueDate: string;
  /** '<secuencia> <n>/<total>' si el compromiso es el paso de una secuencia */
  sequenceTag: string | null;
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

export type QuoteRow = {
  id: string;
  number: string;
  status: QuoteStatus;
  total: number;
  currency: Currency;
  /** Día en que se envió, 'YYYY-MM-DD' */
  sentOn: string;
  /** 'YYYY-MM-DD' */
  expirationDate: string | null;
  target: FollowupTargetRef;
};

export type FollowupOverview = {
  overdue: CommitmentRow[];
  today: CommitmentRow[];
  upcoming: CommitmentRow[];
  waitingOnThem: CommitmentRow[];
  emailsToSend: EmailRow[];
  emailsNoReply: EmailRow[];
  leadsWithoutNextStep: LeadRow[];
  stalledOpportunities: OpportunityCard[];
  quotesNoReply: QuoteRow[];
  quotesExpiring: QuoteRow[];
  subscriptionsDue: SubscriptionDueRow[];
};

export type SubscriptionDueRow = {
  id: string;
  name: string;
  client: FollowupTargetRef;
  /** 'YYYY-MM-DD' */
  endDate: string;
  renewalOpportunityId: string | null;
  /** Ya venció y su renovación sigue abierta */
  overdue: boolean;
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

  // Cotas laxas en la consulta (el día de envío es >= issueDate); el filtro fino es por clave de día
  const quoteSentBefore = dateFromKey(addDaysKey(today, -QUOTE_NO_REPLY_DAYS + 1));

  const [commitments, emails, leads, board, quotes, subscriptions] = await Promise.all([
    prisma.crmCommitment.findMany({
      where: { companyId, status: 'PENDING', AND: [visible] },
      select: { id: true, description: true, party: true, dueDate: true, ...commitmentSequenceSelect, ...ownerSelect },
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
    getOpportunityBoard(companyId, today),
    // Una sola consulta para las dos secciones de presupuestos; la fecha de envío sale del evento más reciente
    prisma.quote.findMany({
      where: {
        companyId,
        status: 'SENT',
        AND: [visible as Prisma.QuoteWhereInput],
        OR: [
          { issueDate: { lt: quoteSentBefore } },
          { expirationDate: { gte: dateFromKey(today), lt: dateFromKey(addDaysKey(today, QUOTE_EXPIRING_DAYS + 1)) } },
        ],
      },
      select: {
        id: true, number: true, status: true, total: true, currency: true, issueDate: true, expirationDate: true,
        crmActivities: {
          where: { type: 'SYSTEM', systemEvent: 'QUOTE_SENT' },
          orderBy: { occurredAt: 'desc' },
          take: 1,
          select: { occurredAt: true },
        },
        ...ownerSelect,
      },
    }),
    // Abonos vigentes que vencen dentro del aviso o ya vencieron (los vencidos solo cuentan con renovación abierta)
    prisma.crmSubscription.findMany({
      where: { companyId, status: 'ACTIVE', endDate: { lte: dateFromKey(addDaysKey(today, RENEWAL_NOTICE_DAYS)) } },
      orderBy: { endDate: 'asc' },
      select: {
        id: true,
        name: true,
        endDate: true,
        contractor: { select: { id: true, name: true } },
        opportunities: {
          where: { stage: { notIn: ['WON', 'LOST'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true },
        },
      },
    }),
  ]);

  const overview: FollowupOverview = {
    overdue: [], today: [], upcoming: [], waitingOnThem: [], emailsToSend: [], emailsNoReply: [], leadsWithoutNextStep: [],
    stalledOpportunities: [], quotesNoReply: [], quotesExpiring: [], subscriptionsDue: [],
  };

  for (const c of commitments) {
    const row: CommitmentRow = {
      id: c.id, description: c.description, party: c.party, dueDate: dateKey(c.dueDate),
      sequenceTag: commitmentSequenceTag(c), target: toTarget(c),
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

  // Ya vienen ordenadas por las reglas del tablero (compareBoardCards)
  overview.stalledOpportunities = Object.values(board.open).flat().filter((o) => o.stalled !== null);

  const noReplyBeforeKey = addDaysKey(today, -QUOTE_NO_REPLY_DAYS);
  const expiringUntilKey = addDaysKey(today, QUOTE_EXPIRING_DAYS);
  for (const q of quotes) {
    const sentEvent = q.crmActivities[0]?.occurredAt;
    const row: QuoteRow = {
      id: q.id, number: q.number, status: q.status, total: Number(q.total), currency: q.currency,
      sentOn: sentEvent ? todayKey(sentEvent) : todayKey(q.issueDate),
      expirationDate: q.expirationDate ? todayKey(q.expirationDate) : null,
      target: toTarget(q),
    };
    if (row.sentOn < noReplyBeforeKey) overview.quotesNoReply.push(row);
    if (row.expirationDate && row.expirationDate >= today && row.expirationDate <= expiringUntilKey) {
      overview.quotesExpiring.push(row);
    }
  }
  overview.quotesNoReply.sort((a, b) => a.sentOn.localeCompare(b.sentOn));
  overview.quotesExpiring.sort((a, b) => (a.expirationDate ?? '').localeCompare(b.expirationDate ?? ''));

  for (const s of subscriptions) {
    const endDate = dateKey(s.endDate);
    const renewalOpportunityId = s.opportunities[0]?.id ?? null;
    const overdue = endDate < today;
    if (overdue && !renewalOpportunityId) continue;
    overview.subscriptionsDue.push({
      id: s.id,
      name: s.name,
      client: { kind: 'client', id: s.contractor.id, name: s.contractor.name },
      endDate,
      renewalOpportunityId,
      overdue,
    });
  }
  overview.subscriptionsDue.sort((a, b) => a.endDate.localeCompare(b.endDate));
  return overview;
}
