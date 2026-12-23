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

/** Candidatos intercambiables: misma fecha, importe, referencia y condición de estar o no en un resumen. */
const equivalenceKey = (c: MatchCandidate) =>
  [c.date, cents(c.amount), normalizeRef(c.reference) ?? '', c.statementId ? 'S' : '-'].join('|');

const byPosition = (a: MergedStatementRow, b: MergedStatementRow) =>
  a.page - b.page || a.line - b.line || a.key.localeCompare(b.key);

export function matchStatementRows(
  rows: MergedStatementRow[],
  candidates: MatchCandidate[],
  ownChecks: OwnCheckCandidate[]
): Record<string, RowMatch> {
  const result: Record<string, RowMatch> = {};
  const used = new Set<string>();
  /** Candidatos que se reservaron para que el usuario elija en un renglón ambiguo. */
  const withheldAll = new Set<string>();
  let open = [...rows].sort(byPosition);

  // Los renglones se resuelven de a uno, siempre en el mismo orden, así el resultado no depende
  // del orden de entrada. Primero los de un solo candidato posible; los dudosos, recién cuando no queda otro.
  while (open.length > 0) {
    const bests = open
      .map((row) => ({ row, best: bestPairs(pairsFor(row, candidates, used)) }))
      .filter((b) => b.best.length > 0);
    if (bests.length === 0) break;

    const topRank = Math.min(...bests.map((b) => rank(b.best[0])));
    const top = bests.filter((b) => rank(b.best[0]) === topRank);
    const withGroups = top.map((b) => ({ ...b, groups: new Set(b.best.map((p) => equivalenceKey(p.candidate))).size }));
    const single = withGroups.find((b) => b.groups === 1);

    if (single) {
      const { candidate } = [...single.best].sort((a, b) => a.candidate.id.localeCompare(b.candidate.id))[0];
      used.add(candidate.id);
      result[single.row.key] = candidate.statementId
        ? { kind: 'ALREADY_IN_STATEMENT', movementId: candidate.id, label: candidate.label }
        : { kind: 'ALREADY_RECORDED', movementId: candidate.id, label: candidate.label };
      open = open.filter((r) => r !== single.row);
    } else {
      const withheld = new Set<string>();
      for (const b of withGroups) {
        const ids = b.best.map((p) => p.candidate.id).sort();
        result[b.row.key] = { kind: 'AMBIGUOUS', movementIds: ids };
        ids.forEach((id) => withheld.add(id));
      }
      withheld.forEach((id) => {
        used.add(id);
        withheldAll.add(id);
      });
      open = open.filter((r) => !(r.key in result));
    }
  }

  // Lo que quedó abierto no tiene candidatos libres. Si cruza con candidatos reservados por un ambiguo,
  // también es ambiguo entre esos: como nuevo duplicaría el movimiento que el otro renglón no elija.
  for (const row of open) {
    const ids = pairsFor(row, candidates.filter((c) => withheldAll.has(c.id)), new Set())
      .map((p) => p.candidate.id)
      .sort();
    if (ids.length > 0) result[row.key] = { kind: 'AMBIGUOUS', movementIds: ids };
  }

  // Cheques propios: solo para lo que no cruzó con ningún movimiento, por número e importe y sin ventana de días.
  const usedChecks = new Set<string>();
  for (const row of [...rows].sort(byPosition)) {
    if (row.key in result) continue;
    result[row.key] = { kind: 'NEW' };
    if (row.kind !== 'CHECK_DEBIT' || !row.checkNumber?.trim() || row.amount === null) continue;
    const number = normalizeCheck(row.checkNumber);
    const amount = cents(Math.abs(row.amount));
    const found = ownChecks.find(
      (c) => !usedChecks.has(c.id) && normalizeCheck(c.checkNumber) === number && cents(c.amount) === amount
    );
    if (found) usedChecks.add(found.id);
    result[row.key] = found ? { kind: 'OWN_CHECK', checkId: found.id } : { kind: 'OWN_CHECK_NOT_FOUND' };
  }
  return result;
}
