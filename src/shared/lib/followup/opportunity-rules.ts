import moment from 'moment';
import type { CrmOpportunityStage, Currency, QuoteStatus } from '@/generated/prisma/enums';
import { OPEN_OPPORTUNITY_STAGES, OPPORTUNITY_STALLED_DAYS } from './constants';
import { todayKey } from './dates';

export type StalledReason = {
  kind: 'overdue' | 'no_next_step' | 'no_movement';
  label: string;
  days?: number;
};

const DISPLAY_QUOTE_STATUSES: QuoteStatus[] = ['SENT', 'ACCEPTED', 'COMPLETED'];
const ACCEPTED_QUOTE_STATUSES: QuoteStatus[] = ['ACCEPTED', 'COMPLETED'];

function isOpen(stage: CrmOpportunityStage): boolean {
  return OPEN_OPPORTUNITY_STAGES.includes(stage);
}

/** Último movimiento de una oportunidad: el mayor entre cambio de etapa y última actividad. */
export function lastMovementAt(stageChangedAt: Date, lastActivityAt: Date | null): Date {
  if (!lastActivityAt) return stageChangedAt;
  return lastActivityAt.getTime() > stageChangedAt.getTime() ? lastActivityAt : stageChangedAt;
}

/** Por qué una oportunidad abierta está trabada, o null si no lo está. */
export function stalledReason(input: {
  stage: CrmOpportunityStage;
  nextStepDueKey: string | null;
  lastMovementAt: Date;
  today: string;
}): StalledReason | null {
  if (!isOpen(input.stage)) return null;
  if (input.nextStepDueKey && input.nextStepDueKey < input.today) {
    return { kind: 'overdue', label: 'Próximo paso vencido' };
  }
  if (!input.nextStepDueKey) {
    return { kind: 'no_next_step', label: 'Sin próximo paso' };
  }
  const days = moment
    .utc(input.today, 'YYYY-MM-DD')
    .diff(moment.utc(todayKey(input.lastMovementAt), 'YYYY-MM-DD'), 'days');
  if (days > OPPORTUNITY_STALLED_DAYS) {
    return { kind: 'no_movement', label: `Sin movimiento hace ${days} días`, days };
  }
  return null;
}

/** Una oportunidad abierta es "para hoy" si su próximo paso vence hoy o ya venció. */
export function isForToday(
  stage: CrmOpportunityStage,
  nextStepDueKey: string | null,
  today: string
): boolean {
  return isOpen(stage) && nextStepDueKey !== null && nextStepDueKey <= today;
}

/** Monto a mostrar: el presupuesto vigente más reciente; si no hay, el monto manual. */
export function pickDisplayAmount(
  quotes: { status: QuoteStatus; issueDate: Date; total: number; currency: Currency }[],
  manual: { amount: number | null; currency: Currency }
): { amount: number; currency: Currency } | null {
  let best: (typeof quotes)[number] | null = null;
  for (const q of quotes) {
    if (!DISPLAY_QUOTE_STATUSES.includes(q.status)) continue;
    if (!best || q.issueDate.getTime() > best.issueDate.getTime()) best = q;
  }
  if (best) return { amount: best.total, currency: best.currency };
  if (manual.amount !== null) return { amount: manual.amount, currency: manual.currency };
  return null;
}

/** El primer presupuesto aceptado (o completado) de la oportunidad. */
export function acceptedQuote(
  quotes: { number: string; status: QuoteStatus }[]
): { number: string } | null {
  const found = quotes.find((q) => ACCEPTED_QUOTE_STATUSES.includes(q.status));
  return found ? { number: found.number } : null;
}

type BoardCard = {
  isOverdue: boolean;
  isToday: boolean;
  stalled: boolean;
  nextStepDueKey: string | null;
  name: string;
};

function rank(c: BoardCard): number {
  if (c.isOverdue) return 0;
  if (c.isToday) return 1;
  if (c.stalled) return 2;
  return 3;
}

/** Orden del tablero: vencidas, hoy, trabadas, y el resto por fecha (sin fecha al final) y nombre. */
export function compareBoardCards(a: BoardCard, b: BoardCard): number {
  const byRank = rank(a) - rank(b);
  if (byRank !== 0) return byRank;
  if (a.nextStepDueKey !== b.nextStepDueKey) {
    if (a.nextStepDueKey === null) return 1;
    if (b.nextStepDueKey === null) return -1;
    return a.nextStepDueKey < b.nextStepDueKey ? -1 : 1;
  }
  return a.name.localeCompare(b.name, 'es');
}
