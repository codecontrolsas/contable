import moment from 'moment';
import { MATCH_WINDOW_DAYS } from '../../../shared/bank-movement-usage/rules';
import type { MergedStatementRow } from './types';

export interface MatchCandidate {
  id: string;
  date: string;
  /** con signo */
  amount: number;
  reference: string | null;
  statementId: string | null;
  label: string;
}

export interface OwnCheckCandidate {
  id: string;
  checkNumber: string;
  amount: number;
}

export type RowMatch =
  | { kind: 'ALREADY_RECORDED'; movementId: string; label: string }
  | { kind: 'ALREADY_IN_STATEMENT'; movementId: string; label: string }
  | { kind: 'AMBIGUOUS'; movementIds: string[] }
  | { kind: 'OWN_CHECK'; checkId: string }
  | { kind: 'OWN_CHECK_NOT_FOUND' }
  | { kind: 'NEW' };

const cents = (value: number) => Math.round(value * 100);
const normalizeRef = (value: string | null) => value?.trim().toLowerCase() || null;
const normalizeCheck = (value: string) => value.trim().replace(/^0+/, '');

interface Pair {
  candidate: MatchCandidate;
  distance: number;
  refMatch: boolean;
}

function pairsFor(row: MergedStatementRow, candidates: MatchCandidate[], used: Set<string>): Pair[] {
  if (row.amount === null || row.date === null) return [];
  const rowCents = cents(row.amount);
  const rowRef = normalizeRef(row.reference);
  const rowDate = moment(row.date, 'YYYY-MM-DD');
  const pairs: Pair[] = [];
  for (const candidate of candidates) {
    if (used.has(candidate.id) || cents(candidate.amount) !== rowCents) continue;
    const distance = Math.abs(rowDate.diff(moment(candidate.date, 'YYYY-MM-DD'), 'days'));
    if (distance > MATCH_WINDOW_DAYS) continue;
    pairs.push({ candidate, distance, refMatch: rowRef !== null && rowRef === normalizeRef(candidate.reference) });
  }
  return pairs;
}

/** Los mejores candidatos del renglón: menor distancia y, a igual distancia, los que coinciden en referencia. */
function bestPairs(pairs: Pair[]): Pair[] {
  if (pairs.length === 0) return [];
  const minDistance = Math.min(...pairs.map((p) => p.distance));
  const closest = pairs.filter((p) => p.distance === minDistance);
  const withRef = closest.filter((p) => p.refMatch);
  return withRef.length > 0 ? withRef : closest;
}

const rank = (pair: Pair) => pair.distance * 2 + (pair.refMatch ? 0 : 1);

export function matchStatementRows(
  rows: MergedStatementRow[],
  candidates: MatchCandidate[],
  ownChecks: OwnCheckCandidate[]
): Record<string, RowMatch> {
  const result: Record<string, RowMatch> = {};
  const pending: MergedStatementRow[] = [];

  for (const row of rows) {
    if (row.kind === 'CHECK_DEBIT' && row.checkNumber?.trim()) {
      const number = normalizeCheck(row.checkNumber);
      const found =
        row.amount === null
          ? undefined
          : ownChecks.find((c) => normalizeCheck(c.checkNumber) === number && cents(c.amount) === cents(Math.abs(row.amount as number)));
      result[row.key] = found ? { kind: 'OWN_CHECK', checkId: found.id } : { kind: 'OWN_CHECK_NOT_FOUND' };
    } else {
      pending.push(row);
    }
  }

  const used = new Set<string>();
  let open = pending;
  while (open.length > 0) {
    const bests = open.map((row) => ({ row, best: bestPairs(pairsFor(row, candidates, used)) }));
    const withCandidates = bests.filter((b) => b.best.length > 0);
    if (withCandidates.length === 0) break;

    const topRank = Math.min(...withCandidates.map((b) => rank(b.best[0])));
    const top = withCandidates.filter((b) => rank(b.best[0]) === topRank);
    const first = top[0];

    if (first.best.length === 1) {
      const { candidate } = first.best[0];
      used.add(candidate.id);
      result[first.row.key] = candidate.statementId
        ? { kind: 'ALREADY_IN_STATEMENT', movementId: candidate.id, label: candidate.label }
        : { kind: 'ALREADY_RECORDED', movementId: candidate.id, label: candidate.label };
      open = open.filter((r) => r !== first.row);
    } else {
      const consumed = new Set(first.best.map((p) => p.candidate.id));
      for (const b of top) {
        if (b.best.some((p) => consumed.has(p.candidate.id))) {
          result[b.row.key] = { kind: 'AMBIGUOUS', movementIds: b.best.map((p) => p.candidate.id) };
        }
      }
      consumed.forEach((id) => used.add(id));
      open = open.filter((r) => !(r.key in result));
    }
  }

  for (const row of pending) if (!(row.key in result)) result[row.key] = { kind: 'NEW' };
  return result;
}
