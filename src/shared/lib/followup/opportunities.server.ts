import 'server-only';

import moment from 'moment';
import type { Prisma } from '@/generated/prisma/client';
import type { CrmOpportunityStage, Currency } from '@/generated/prisma/enums';
import { prisma } from '@/shared/lib/prisma';
import { CLOSED_VISIBLE_DAYS } from './constants';
import { dateKey, todayKey } from './dates';
import {
  acceptedQuote,
  compareBoardCards,
  lastMovementAt,
  pickDisplayAmount,
  stalledReason,
  type StalledReason,
} from './opportunity-rules';
import type { FollowupTargetRef } from './queries.server';
import { commitmentSequenceSelect, commitmentSequenceTag, type CommitmentSequenceRow } from './sequence-tag';
import { visibleFollowupWhere } from './visibility';

export type OpenOpportunityStage = 'CONTACT' | 'QUOTE_SENT' | 'NEGOTIATION';

export type OpportunityCard = {
  id: string;
  name: string;
  stage: CrmOpportunityStage;
  target: FollowupTargetRef;
  nextStep: { id: string; description: string; dueDate: string } | null;
  /** '<secuencia> <n>/<total>' si el próximo paso viene de una secuencia */
  nextStepTag: string | null;
  isOverdue: boolean;
  isToday: boolean;
  stalled: StalledReason | null;
  acceptedQuote: { number: string } | null;
  amount: { amount: number; currency: Currency } | null;
  /** 'YYYY-MM-DD' */
  expectedCloseDate: string | null;
  /** ISO 8601 */
  closedAt: string | null;
  /** Es la renovación de un abono */
  isRenewal: boolean;
};

export type OpportunityBoard = {
  open: Record<OpenOpportunityStage, OpportunityCard[]>;
  won: OpportunityCard[];
  lost: OpportunityCard[];
};

/** Lo que hace falta de una oportunidad para armar su tarjeta (un solo select con relaciones anidadas). */
export const opportunityCardSelect = {
  id: true,
  name: true,
  stage: true,
  amount: true,
  currency: true,
  expectedCloseDate: true,
  stageChangedAt: true,
  closedAt: true,
  subscriptionId: true,
  lead: { select: { id: true, name: true } },
  contractor: { select: { id: true, name: true } },
  commitments: {
    where: { status: 'PENDING', party: 'US' },
    orderBy: { dueDate: 'asc' },
    take: 1,
    select: { id: true, description: true, dueDate: true, ...commitmentSequenceSelect },
  },
  activities: {
    where: { type: { not: 'SYSTEM' } },
    orderBy: { occurredAt: 'desc' },
    take: 1,
    select: { occurredAt: true },
  },
  quotes: {
    select: { number: true, status: true, issueDate: true, total: true, currency: true },
  },
} as const;

type CardRow = {
  id: string;
  name: string;
  stage: CrmOpportunityStage;
  amount: { toString(): string } | null;
  currency: Currency;
  expectedCloseDate: Date | null;
  stageChangedAt: Date;
  closedAt: Date | null;
  subscriptionId: string | null;
  lead: { id: string; name: string } | null;
  contractor: { id: string; name: string } | null;
  commitments: ({ id: string; description: string; dueDate: Date } & CommitmentSequenceRow)[];
  activities: { occurredAt: Date }[];
  quotes: {
    number: string;
    status: Parameters<typeof acceptedQuote>[0][number]['status'];
    issueDate: Date;
    total: { toString(): string };
    currency: Currency;
  }[];
};

/** Tarjeta lista para el cliente: sin Decimal ni Date. */
export function toOpportunityCard(row: CardRow, today: string): OpportunityCard {
  const next = row.commitments[0] ?? null;
  const nextKey = next ? dateKey(next.dueDate) : null;
  const quotes = row.quotes.map((q) => ({ ...q, total: Number(q.total) }));
  const stalled = stalledReason({
    stage: row.stage,
    nextStepDueKey: nextKey,
    lastMovementAt: lastMovementAt(row.stageChangedAt, row.activities[0]?.occurredAt ?? null),
    today,
  });
  const open = row.stage !== 'WON' && row.stage !== 'LOST';
  return {
    id: row.id,
    name: row.name,
    stage: row.stage,
    target: row.contractor
      ? { kind: 'client', id: row.contractor.id, name: row.contractor.name }
      : { kind: 'lead', id: row.lead?.id ?? '', name: row.lead?.name ?? '' },
    nextStep: next && nextKey ? { id: next.id, description: next.description, dueDate: nextKey } : null,
    nextStepTag: next ? commitmentSequenceTag(next) : null,
    isOverdue: open && nextKey !== null && nextKey < today,
    isToday: open && nextKey === today,
    stalled,
    // Ya cerrada, sugerir "marcar como ganada" no tiene sentido
    acceptedQuote: open ? acceptedQuote(quotes) : null,
    amount: pickDisplayAmount(quotes, {
      amount: row.amount === null ? null : Number(row.amount),
      currency: row.currency,
    }),
    expectedCloseDate: row.expectedCloseDate ? dateKey(row.expectedCloseDate) : null,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    isRenewal: row.subscriptionId != null,
  };
}

const compareCards = (a: OpportunityCard, b: OpportunityCard) =>
  compareBoardCards(
    { isOverdue: a.isOverdue, isToday: a.isToday, stalled: a.stalled !== null, nextStepDueKey: a.nextStep?.dueDate ?? null, name: a.name },
    { isOverdue: b.isOverdue, isToday: b.isToday, stalled: b.stalled !== null, nextStepDueKey: b.nextStep?.dueDate ?? null, name: b.name }
  );

const byClosedAtDesc = (a: OpportunityCard, b: OpportunityCard) => (b.closedAt ?? '').localeCompare(a.closedAt ?? '');

/**
 * Tablero de oportunidades: abiertas y cerradas en los últimos CLOSED_VISIBLE_DAYS, en una sola consulta.
 * Visibilidad como Seguimiento: oportunidades de leads rechazados, inactivos o eliminados no aparecen.
 * `isForToday` y el orden de las columnas salen de las reglas puras.
 */
export async function getOpportunityBoard(companyId: string, today: string = todayKey()): Promise<OpportunityBoard> {
  const closedSince = moment().subtract(CLOSED_VISIBLE_DAYS, 'days').toDate();
  const rows = await prisma.crmOpportunity.findMany({
    where: {
      companyId,
      AND: [visibleFollowupWhere() as Prisma.CrmOpportunityWhereInput],
      OR: [{ stage: { in: ['CONTACT', 'QUOTE_SENT', 'NEGOTIATION'] } }, { closedAt: { gte: closedSince } }],
    },
    select: opportunityCardSelect,
  });

  const board: OpportunityBoard = { open: { CONTACT: [], QUOTE_SENT: [], NEGOTIATION: [] }, won: [], lost: [] };
  for (const row of rows) {
    const card = toOpportunityCard(row, today);
    if (card.stage === 'WON') board.won.push(card);
    else if (card.stage === 'LOST') board.lost.push(card);
    else board.open[card.stage as OpenOpportunityStage].push(card);
  }
  for (const column of Object.values(board.open)) column.sort(compareCards);
  board.won.sort(byClosedAtDesc);
  board.lost.sort(byClosedAtDesc);
  return board;
}
