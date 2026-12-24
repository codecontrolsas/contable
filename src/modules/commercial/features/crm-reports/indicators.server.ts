import 'server-only';

import moment from 'moment';
import type { Prisma } from '@/generated/prisma/client';
import type { CrmActivityType, CrmLossReason, CrmOpportunityStage, Currency, LeadStatus, QuoteStatus } from '@/generated/prisma/enums';
import { prisma } from '@/shared/lib/prisma';
import {
  ACTIVE_LEAD_STATUSES,
  OPPORTUNITY_STALLED_DAYS,
  addDaysKey,
  average,
  countSalesActions,
  daysBetweenKeys,
  dateFromKey,
  dateKey,
  inPeriod,
  pickDisplayAmount,
  rate,
  sumByCurrency,
  todayKey,
  visibleFollowupWhere,
  type IndicatorId,
  type Period,
} from '@/shared/lib/followup';
import { getFollowupOverview, type FollowupOverview, type FollowupTargetRef } from '@/shared/lib/followup/queries.server';
import { formatCurrency } from '@/shared/utils/formatters';
import { crmActivityTypeLabels, lossReasonLabels } from '@/shared/utils/mappers';
import type { DetailRow, IndicatorMeasure } from './types';

const BASE = '/dashboard/company/commercial';
const MANUAL_TYPES: CrmActivityType[] = ['CALL', 'MEETING', 'VISIT', 'WHATSAPP', 'EMAIL'];
const ACTIVITY_TYPE_OF: Partial<Record<IndicatorId, CrmActivityType>> = {
  calls: 'CALL',
  meetings: 'MEETING',
  visits: 'VISIT',
  whatsapps: 'WHATSAPP',
};

type Owner = { lead: { id: string; name: string } | null; contractor: { id: string; name: string } | null };
const ownerSelect = {
  lead: { select: { id: true, name: true } },
  contractor: { select: { id: true, name: true } },
} as const;

type Linked = { activities: { type: CrmActivityType; occurredAt: Date }[]; emailsSentAt: Date[]; quoteSent: Map<string, Date> };

type ActivityRec = Owner & { id: string; type: CrmActivityType; summary: string; occurredAt: Date };
type QuoteSentRec = Owner & { id: string; occurredAt: Date; quoteId: string | null; quote: { number: string } | null };
type EmailRec = Owner & { id: string; subject: string; sentAt: Date | null };
type DoneRec = Owner & { id: string; description: string; completedAt: Date | null };
type QuoteRec = Owner & { id: string; number: string; createdAt: Date };
type OppCreatedRec = Owner & { id: string; name: string; createdAt: Date };
type ClosedRec = Owner & {
  id: string;
  name: string;
  stage: CrmOpportunityStage;
  amount: { toString(): string } | null;
  currency: Currency;
  lossReason: CrmLossReason | null;
  createdAt: Date;
  closedAt: Date | null;
  subscriptionId: string | null;
  quotes: { status: QuoteStatus; issueDate: Date; total: { toString(): string }; currency: Currency }[];
};
type ConvertedRec = { id: string; name: string; convertedAt: Date | null; convertedToClientId: string | null };

/** Los registros de la ventana pedida, ya traídos; cada indicador filtra por su período en JS. */
export type PeriodData = {
  activities: ActivityRec[];
  quoteSent: QuoteSentRec[];
  emails: EmailRec[];
  done: DoneRec[];
  quotes: QuoteRec[];
  oppsCreated: OppCreatedRec[];
  closed: ClosedRec[];
  converted: ConvertedRec[];
  linkedByOpportunity: Map<string, Linked>;
  linkedByLead: Map<string, Linked>;
};

type Computed = { measure: IndicatorMeasure; rows: DetailRow[]; /** registros que componen el valor */ total: number };

const NEEDS: Record<string, IndicatorId[]> = {
  activities: ['calls', 'meetings', 'visits', 'whatsapps', 'total_actions'],
  quoteSent: ['quotes_sent', 'total_actions'],
  emails: ['emails_sent', 'total_actions'],
  done: ['commitments_done'],
  quotes: ['quotes_created'],
  oppsCreated: ['opportunities_created'],
  closed: [
    'won', 'lost', 'won_amount', 'close_rate', 'loss_reasons', 'renewals_won', 'renewals_lost', 'renewed_amount',
    'actions_per_won', 'days_to_win',
  ],
  converted: ['leads_converted', 'actions_per_conversion'],
};

const wantsAny = (ids: ReadonlySet<IndicatorId>, source: keyof typeof NEEDS) => NEEDS[source].some((id) => ids.has(id));

const targetOf = ({ lead, contractor }: Owner): { name: string; href: string | null } =>
  contractor
    ? { name: contractor.name, href: `${BASE}/clients/${contractor.id}?tab=followup` }
    : lead
      ? { name: lead.name, href: `${BASE}/leads/${lead.id}` }
      : { name: '—', href: null };

const targetHref = (t: FollowupTargetRef): string | null =>
  !t.id ? null : t.kind === 'lead' ? `${BASE}/leads/${t.id}` : `${BASE}/clients/${t.id}?tab=followup`;

const opportunityHref = (id: string) => `${BASE}/opportunities?open=${id}`;
const dayLabel = (d: Date) => moment.utc(todayKey(d), 'YYYY-MM-DD').format('DD/MM/YYYY');

function emptyLinked(): Linked {
  return { activities: [], emailsSentAt: [], quoteSent: new Map() };
}

function linkedFor(map: Map<string, Linked>, key: string | null): Linked {
  if (!key) return emptyLinked();
  let entry = map.get(key);
  if (!entry) {
    entry = emptyLinked();
    map.set(key, entry);
  }
  return entry;
}

/**
 * Una consulta por fuente para toda la ventana `range` (solo las que piden los indicadores). Los timestamps se
 * acotan con un día de margen antes y dos después y el día argentino se decide en JS (mismo criterio que la Fase 2).
 */
export async function loadPeriodData(companyId: string, range: Period, ids: ReadonlySet<IndicatorId>): Promise<PeriodData> {
  const gte = dateFromKey(addDaysKey(range.from, -1));
  const lt = dateFromKey(addDaysKey(range.to, 2));
  const window = { gte, lt };
  const visible = visibleFollowupWhere();
  const none = Promise.resolve([] as never[]);

  const [activities, quoteSent, emails, done, quotes, oppsCreated, closed, converted] = await Promise.all([
    wantsAny(ids, 'activities')
      ? prisma.crmActivity.findMany({
          where: { companyId, AND: [visible as Prisma.CrmActivityWhereInput], type: { in: MANUAL_TYPES }, occurredAt: window },
          select: { id: true, type: true, summary: true, occurredAt: true, ...ownerSelect },
        })
      : none,
    wantsAny(ids, 'quoteSent')
      ? prisma.crmActivity.findMany({
          where: {
            companyId,
            AND: [visible as Prisma.CrmActivityWhereInput],
            type: 'SYSTEM',
            systemEvent: 'QUOTE_SENT',
            occurredAt: window,
          },
          select: { id: true, occurredAt: true, quoteId: true, quote: { select: { number: true } }, ...ownerSelect },
        })
      : none,
    wantsAny(ids, 'emails')
      ? prisma.crmEmail.findMany({
          where: { companyId, AND: [visible], sentAt: window },
          select: { id: true, subject: true, sentAt: true, ...ownerSelect },
        })
      : none,
    wantsAny(ids, 'done')
      ? prisma.crmCommitment.findMany({
          where: { companyId, AND: [visible], party: 'US', status: 'DONE', completedAt: window },
          select: { id: true, description: true, completedAt: true, ...ownerSelect },
        })
      : none,
    wantsAny(ids, 'quotes')
      ? prisma.quote.findMany({
          where: { companyId, AND: [visible as Prisma.QuoteWhereInput], createdAt: window },
          select: { id: true, number: true, createdAt: true, ...ownerSelect },
        })
      : none,
    wantsAny(ids, 'oppsCreated')
      ? prisma.crmOpportunity.findMany({
          where: { companyId, AND: [visible as Prisma.CrmOpportunityWhereInput], createdAt: window },
          select: { id: true, name: true, createdAt: true, ...ownerSelect },
        })
      : none,
    wantsAny(ids, 'closed')
      ? prisma.crmOpportunity.findMany({
          where: {
            companyId,
            AND: [visible as Prisma.CrmOpportunityWhereInput],
            stage: { in: ['WON', 'LOST'] },
            closedAt: window,
          },
          select: {
            id: true, name: true, stage: true, amount: true, currency: true, lossReason: true, createdAt: true,
            closedAt: true, subscriptionId: true,
            quotes: { select: { status: true, issueDate: true, total: true, currency: true } },
            ...ownerSelect,
          },
        })
      : none,
    wantsAny(ids, 'converted')
      ? prisma.lead.findMany({
          where: { companyId, convertedAt: window },
          select: { id: true, name: true, convertedAt: true, convertedToClientId: true },
        })
      : none,
  ]);

  const data: PeriodData = {
    activities, quoteSent, emails, done, quotes, oppsCreated, closed, converted,
    linkedByOpportunity: new Map(), linkedByLead: new Map(),
  };

  // Acciones vinculadas a los negocios ganados / leads convertidos: una consulta por fuente para todos
  const oppIds = ids.has('actions_per_won') ? closed.filter((o) => o.stage === 'WON').map((o) => o.id) : [];
  const leadIds = ids.has('actions_per_conversion') ? converted.map((l) => l.id) : [];
  if (oppIds.length > 0 || leadIds.length > 0) {
    const links: Prisma.CrmActivityWhereInput[] = [];
    if (oppIds.length > 0) links.push({ opportunityId: { in: oppIds } });
    if (leadIds.length > 0) links.push({ leadId: { in: leadIds } });
    const [linkedActivities, linkedEmails] = await Promise.all([
      prisma.crmActivity.findMany({
        where: {
          companyId,
          OR: links,
          AND: [{ OR: [{ type: { in: MANUAL_TYPES } }, { type: 'SYSTEM', systemEvent: 'QUOTE_SENT' }] }],
        },
        select: { id: true, type: true, occurredAt: true, quoteId: true, opportunityId: true, leadId: true },
      }),
      prisma.crmEmail.findMany({
        where: { companyId, OR: links as Prisma.CrmEmailWhereInput[], sentAt: { not: null } },
        select: { sentAt: true, opportunityId: true, leadId: true },
      }),
    ]);
    const oppSet = new Set(oppIds);
    const leadSet = new Set(leadIds);
    const targets = (opportunityId: string | null, leadId: string | null): Linked[] => [
      ...(opportunityId && oppSet.has(opportunityId) ? [linkedFor(data.linkedByOpportunity, opportunityId)] : []),
      ...(leadId && leadSet.has(leadId) ? [linkedFor(data.linkedByLead, leadId)] : []),
    ];
    for (const a of linkedActivities) {
      for (const linked of targets(a.opportunityId, a.leadId)) {
        if (a.type === 'SYSTEM') {
          // Un presupuesto cuenta una vez: el primer envío
          const key = a.quoteId ?? a.id;
          const seen = linked.quoteSent.get(key);
          if (!seen || a.occurredAt < seen) linked.quoteSent.set(key, a.occurredAt);
        } else {
          linked.activities.push({ type: a.type, occurredAt: a.occurredAt });
        }
      }
    }
    for (const e of linkedEmails) {
      if (!e.sentAt) continue;
      for (const linked of targets(e.opportunityId, e.leadId)) linked.emailsSentAt.push(e.sentAt);
    }
  }
  return data;
}

const inP = (d: Date | null, period: Period) => d !== null && inPeriod(todayKey(d), period);
const byNewest = <T extends { at: Date }>(items: T[]) => [...items].sort((a, b) => b.at.getTime() - a.at.getTime());

type Item = { at: Date; row: DetailRow };

function fromItems(items: Item[]): Computed {
  const sorted = byNewest(items);
  return { measure: { count: sorted.length }, rows: sorted.map((i) => i.row), total: sorted.length };
}

/** Presupuestos distintos con envío en el período (el primer evento de cada uno). */
function quotesSentIn(data: PeriodData, period: Period): QuoteSentRec[] {
  const first = new Map<string, QuoteSentRec>();
  const sorted = [...data.quoteSent].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  for (const e of sorted) {
    if (!inP(e.occurredAt, period)) continue;
    const key = e.quoteId ?? e.id;
    if (!first.has(key)) first.set(key, e);
  }
  return [...first.values()];
}

const activityItem = (a: ActivityRec): Item => ({
  at: a.occurredAt,
  row: {
    label: targetOf(a).name,
    sublabel: `${crmActivityTypeLabels[a.type]} · ${a.summary}`,
    href: targetOf(a).href,
    value: dayLabel(a.occurredAt),
  },
});
const emailItem = (e: EmailRec): Item => ({
  at: e.sentAt ?? new Date(0),
  row: { label: e.subject, sublabel: targetOf(e).name, href: targetOf(e).href, value: e.sentAt ? dayLabel(e.sentAt) : undefined },
});
const quoteSentItem = (e: QuoteSentRec): Item => ({
  at: e.occurredAt,
  row: {
    label: e.quote ? `Presupuesto ${e.quote.number}` : 'Presupuesto',
    sublabel: targetOf(e).name,
    href: e.quoteId ? `${BASE}/quotes/${e.quoteId}` : targetOf(e).href,
    value: dayLabel(e.occurredAt),
  },
});

const money = (amount: number | null, currency: Currency) => (amount === null ? '—' : formatCurrency(amount, currency));
/** Mismo monto que muestra el tablero: presupuesto vigente más reciente; si no hay, el monto manual. */
const displayAmountOf = (o: ClosedRec) =>
  pickDisplayAmount(
    o.quotes.map((q) => ({ ...q, total: Number(q.total) })),
    { amount: o.amount === null ? null : Number(o.amount), currency: o.currency }
  );

const closedItem = (o: ClosedRec, value?: string): Item => ({
  at: o.closedAt ?? o.createdAt,
  row: { label: o.name, sublabel: targetOf(o).name, href: opportunityHref(o.id), value },
});

function salesActionsOf(linked: Linked | undefined, until: Date): number {
  const l = linked ?? emptyLinked();
  return countSalesActions({
    activities: l.activities,
    emailsSentAt: l.emailsSentAt,
    quoteSentAt: [...l.quoteSent.values()],
    until,
  });
}

function moneyComputed(opps: ClosedRec[]): Computed {
  const shown = opps.map((o) => ({ opp: o, display: displayAmountOf(o) }));
  const totals = sumByCurrency(
    shown.flatMap((s) => (s.display ? [{ amount: s.display.amount, currency: s.display.currency }] : []))
  );
  const order = (c: Currency | undefined) => {
    const idx = c ? totals.findIndex((t) => t.currency === c) : -1;
    return idx === -1 ? totals.length : idx;
  };
  const rows = shown
    .sort(
      (a, b) =>
        order(a.display?.currency) - order(b.display?.currency) ||
        (b.opp.closedAt?.getTime() ?? 0) - (a.opp.closedAt?.getTime() ?? 0)
    )
    .map((s) => closedItem(s.opp, s.display ? money(s.display.amount, s.display.currency) : '—').row);
  return { measure: { money: totals }, rows, total: opps.length };
}

function averageComputed(items: { value: number; item: Item }[], unit: (n: number) => string): Computed {
  const sorted = [...items].sort((a, b) => b.item.at.getTime() - a.item.at.getTime());
  return {
    measure: { average: average(items.map((i) => i.value)) },
    rows: sorted.map((i) => ({ ...i.item.row, value: unit(i.value) })),
    total: items.length,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Cálculo de un indicador de período sobre los datos ya cargados. */
export function computePeriodIndicator(id: IndicatorId, period: Period, data: PeriodData): Computed {
  const manual = () => data.activities.filter((a) => inP(a.occurredAt, period));
  const closedIn = (stage: CrmOpportunityStage, renewalsOnly = false) =>
    data.closed.filter((o) => o.stage === stage && inP(o.closedAt, period) && (!renewalsOnly || o.subscriptionId !== null));

  switch (id) {
    case 'quotes_created':
      return fromItems(
        data.quotes.filter((q) => inP(q.createdAt, period)).map((q) => ({
          at: q.createdAt,
          row: { label: `Presupuesto ${q.number}`, sublabel: targetOf(q).name, href: `${BASE}/quotes/${q.id}`, value: dayLabel(q.createdAt) },
        }))
      );
    case 'quotes_sent':
      return fromItems(quotesSentIn(data, period).map(quoteSentItem));
    case 'emails_sent':
      return fromItems(data.emails.filter((e) => inP(e.sentAt, period)).map(emailItem));
    case 'calls':
    case 'meetings':
    case 'visits':
    case 'whatsapps':
      return fromItems(manual().filter((a) => a.type === ACTIVITY_TYPE_OF[id]).map(activityItem));
    case 'total_actions':
      return fromItems([
        ...manual().map(activityItem),
        ...data.emails.filter((e) => inP(e.sentAt, period)).map(emailItem),
        ...quotesSentIn(data, period).map(quoteSentItem),
      ]);
    case 'commitments_done':
      return fromItems(
        data.done.filter((c) => inP(c.completedAt, period)).map((c) => ({
          at: c.completedAt ?? new Date(0),
          row: { label: c.description, sublabel: targetOf(c).name, href: targetOf(c).href, value: c.completedAt ? dayLabel(c.completedAt) : undefined },
        }))
      );
    case 'opportunities_created':
      return fromItems(
        data.oppsCreated.filter((o) => inP(o.createdAt, period)).map((o) => ({
          at: o.createdAt,
          row: { label: o.name, sublabel: targetOf(o).name, href: opportunityHref(o.id), value: dayLabel(o.createdAt) },
        }))
      );
    case 'won':
      return fromItems(closedIn('WON').map((o) => closedItem(o, o.closedAt ? dayLabel(o.closedAt) : undefined)));
    case 'lost':
      return fromItems(closedIn('LOST').map((o) => closedItem(o, o.closedAt ? dayLabel(o.closedAt) : undefined)));
    case 'renewals_won':
      return fromItems(closedIn('WON', true).map((o) => closedItem(o, o.closedAt ? dayLabel(o.closedAt) : undefined)));
    case 'renewals_lost':
      return fromItems(closedIn('LOST', true).map((o) => closedItem(o, o.closedAt ? dayLabel(o.closedAt) : undefined)));
    case 'won_amount':
      return moneyComputed(closedIn('WON'));
    case 'renewed_amount':
      return moneyComputed(closedIn('WON', true));
    case 'close_rate': {
      const won = closedIn('WON');
      const lost = closedIn('LOST');
      const items = [
        ...won.map((o) => closedItem(o, 'Ganada')),
        ...lost.map((o) => closedItem(o, 'Perdida')),
      ];
      return { ...fromItems(items), measure: { percent: rate(won.length, won.length + lost.length) } };
    }
    case 'loss_reasons': {
      const lost = closedIn('LOST');
      const counts = new Map<string, number>();
      for (const o of lost) {
        const label = o.lossReason ? lossReasonLabels[o.lossReason] : 'Sin motivo';
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      const breakdown = [...counts.entries()]
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
      return {
        measure: { breakdown },
        rows: breakdown.map((b) => ({ label: b.label, href: null, value: String(b.count) })),
        total: lost.length,
      };
    }
    case 'leads_converted':
      return fromItems(data.converted.filter((l) => inP(l.convertedAt, period)).map(convertedItem));
    case 'actions_per_won':
      return averageComputed(
        closedIn('WON').map((o) => ({
          value: salesActionsOf(data.linkedByOpportunity.get(o.id), o.closedAt ?? new Date()),
          item: closedItem(o),
        })),
        (n) => plural(n, 'acción', 'acciones')
      );
    case 'actions_per_conversion':
      return averageComputed(
        data.converted.filter((l) => inP(l.convertedAt, period)).map((l) => ({
          value: salesActionsOf(data.linkedByLead.get(l.id), l.convertedAt ?? new Date()),
          item: convertedItem(l),
        })),
        (n) => plural(n, 'acción', 'acciones')
      );
    case 'days_to_win':
      return averageComputed(
        closedIn('WON').map((o) => ({
          value: Math.max(0, daysBetweenKeys(todayKey(o.createdAt), todayKey(o.closedAt ?? o.createdAt))),
          item: closedItem(o),
        })),
        (n) => plural(n, 'día', 'días')
      );
    default:
      throw new Error(`El indicador ${id} no es de período`);
  }
}

const convertedItem = (l: ConvertedRec): Item => ({
  at: l.convertedAt ?? new Date(0),
  row: {
    label: l.name,
    href: l.convertedToClientId ? `${BASE}/clients/${l.convertedToClientId}?tab=followup` : `${BASE}/leads/${l.id}`,
    value: l.convertedAt ? dayLabel(l.convertedAt) : undefined,
  },
});

// ---- Foto de hoy ----

type UnattendedLead = { id: string; name: string; status: LeadStatus };

export type SnapshotData = { overview: FollowupOverview | null; leads: UnattendedLead[] | null };

const SNAPSHOT_OVERVIEW: IndicatorId[] = ['opportunities_stalled', 'commitments_overdue', 'quotes_no_reply', 'emails_no_reply'];

/**
 * Leads activos sin acción manual, mail enviado ni compromiso cumplido en los últimos OPPORTUNITY_STALLED_DAYS días
 * y sin compromiso nuestro pendiente de hoy en adelante. Las cotas de la consulta son laxas; el día se decide en JS.
 */
async function loadUnattendedLeads(companyId: string, today: string): Promise<UnattendedLead[]> {
  const cutoff = addDaysKey(today, -OPPORTUNITY_STALLED_DAYS);
  const lax = dateFromKey(addDaysKey(cutoff, -1));
  const leads = await prisma.lead.findMany({
    where: { companyId, isActive: true, status: { in: ACTIVE_LEAD_STATUSES } },
    select: {
      id: true,
      name: true,
      status: true,
      crmActivities: { where: { type: { in: MANUAL_TYPES }, occurredAt: { gte: lax } }, select: { occurredAt: true } },
      crmEmails: { where: { sentAt: { gte: lax } }, select: { sentAt: true } },
      crmCommitments: {
        where: {
          OR: [
            { status: 'PENDING', party: 'US', dueDate: { gte: dateFromKey(today) } },
            { status: 'DONE', completedAt: { gte: lax } },
          ],
        },
        select: { status: true, party: true, dueDate: true, completedAt: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  });
  const recent = (d: Date | null) => d !== null && todayKey(d) >= cutoff;
  return leads
    .filter((l) => {
      if (l.crmActivities.some((a) => recent(a.occurredAt))) return false;
      if (l.crmEmails.some((e) => recent(e.sentAt))) return false;
      return !l.crmCommitments.some((c) =>
        c.status === 'PENDING' ? c.party === 'US' && dateKey(c.dueDate) >= today : recent(c.completedAt)
      );
    })
    .map(({ id, name, status }) => ({ id, name, status }));
}

export async function loadSnapshotData(companyId: string, ids: ReadonlySet<IndicatorId>, today: string = todayKey()): Promise<SnapshotData> {
  const [overview, leads] = await Promise.all([
    SNAPSHOT_OVERVIEW.some((id) => ids.has(id)) ? getFollowupOverview(companyId, today) : null,
    ids.has('leads_unattended') ? loadUnattendedLeads(companyId, today) : null,
  ]);
  return { overview, leads };
}

export function computeSnapshotIndicator(id: IndicatorId, data: SnapshotData): Computed {
  const overview = data.overview;
  let rows: DetailRow[] = [];
  switch (id) {
    case 'leads_unattended':
      rows = (data.leads ?? []).map((l) => ({ label: l.name, href: `${BASE}/leads/${l.id}` }));
      break;
    case 'opportunities_stalled':
      rows = (overview?.stalledOpportunities ?? []).map((o) => ({
        label: o.name,
        sublabel: o.target.name,
        href: opportunityHref(o.id),
        value: o.stalled?.label,
      }));
      break;
    case 'commitments_overdue':
      rows = (overview?.overdue ?? []).map((c) => ({
        label: c.description,
        sublabel: c.target.name,
        href: targetHref(c.target),
        value: moment.utc(c.dueDate, 'YYYY-MM-DD').format('DD/MM/YYYY'),
      }));
      break;
    case 'quotes_no_reply':
      rows = (overview?.quotesNoReply ?? []).map((q) => ({
        label: `Presupuesto ${q.number}`,
        sublabel: q.target.name,
        href: `${BASE}/quotes/${q.id}`,
        value: moment.utc(q.sentOn, 'YYYY-MM-DD').format('DD/MM/YYYY'),
      }));
      break;
    case 'emails_no_reply':
      rows = (overview?.emailsNoReply ?? []).map((e) => ({
        label: e.subject,
        sublabel: e.target.name,
        href: targetHref(e.target),
        value: e.sentAt ? dayLabel(e.sentAt) : undefined,
      }));
      break;
    default:
      throw new Error(`El indicador ${id} no es una foto de hoy`);
  }
  return { measure: { count: rows.length }, rows, total: rows.length };
}
