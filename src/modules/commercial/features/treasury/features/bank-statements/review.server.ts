import 'server-only';

import moment from 'moment';

import type { BankMovementType } from '@/generated/prisma/enums';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import { parseImportedDate } from '@/shared/utils/import-dates';

import { MATCH_WINDOW_DAYS } from '../../shared/bank-movement-usage/rules';
import type { PrismaTransactionClient } from '../bank-movements/lib/journal-entry.server';
import { isIncomeBankMovementType } from '../bank-movements/lib/movement-direction';
import { suggestPartiesByTaxId } from '../bank-movements/lib/suggest-party.server';
import { checkStatementBalance, type BalanceCheck } from './lib/balance';
import { allowedDestinationsFor, suggestDestination, suggestMovementType, type RowDestination } from './lib/destination';
import { matchStatementRows, type MatchCandidate, type OwnCheckCandidate, type RowMatch } from './lib/match';
import { mergeStatementPages } from './lib/merge';
import type { MergedStatement, MergedStatementHeader, MergedStatementRow } from './lib/types';
import { firstIssueMessage, statementReviewInputSchema, type StatementReviewInput } from './validators';

const ISO = 'YYYY-MM-DD';
/** Las fechas sin hora se guardan como medianoche de Argentina (ver import-dates). */
const ARGENTINA_OFFSET_MINUTES = -180;

export type ReviewRow = MergedStatementRow & {
  match: RowMatch;
  destination: RowDestination;
  movementType: BankMovementType;
  suggestedAccountId: string | null;
  suggestedPartyId: string | null;
};

/** Movimiento libre entre los que puede elegir el usuario cuando un renglón cruza con varios. */
export interface AmbiguousOption {
  movementId: string;
  label: string;
  /** YYYY-MM-DD */
  date: string;
  /** con signo */
  amount: number;
}

export interface StatementReview {
  statement: MergedStatement;
  balance: BalanceCheck;
  accountMismatch: boolean;
  rows: ReviewRow[];
  /** Por clave de renglón ambiguo: los movimientos libres (sin resumen) entre los que elegir. */
  ambiguousOptions: Record<string, AmbiguousOption[]>;
}

/** Movimiento de la cuenta contra el que puede cruzar un renglón. */
export interface StatementCandidate extends MatchCandidate {
  /** Cheque de terceros depositado de este movimiento: se acredita al conciliarlo. */
  thirdPartyCheckId: string | null;
}

export interface StatementCandidates {
  candidates: StatementCandidate[];
  ownChecks: OwnCheckCandidate[];
}

/** Fecha guardada a YYYY-MM-DD, en el huso en que se guardó. */
const toIsoDate = (date: Date) => moment(date).utcOffset(ARGENTINA_OFFSET_MINUTES).format(ISO);
const isIsoDate = (value: string | null): value is string => !!value && moment(value, ISO, true).isValid();

/**
 * Candidatos para cruzar renglones del resumen: todos los movimientos de la cuenta entre la primera y
 * la última fecha (período y renglones) ±5 días, estén o no en otro resumen, y los cheques propios
 * entregados. La revisión y la aplicación (dentro de su transacción) usan esta misma carga.
 */
export async function loadStatementCandidates(
  db: PrismaTransactionClient,
  args: { companyId: string; bankAccountId: string; dates: (string | null)[] }
): Promise<StatementCandidates> {
  const { companyId, bankAccountId } = args;
  const dates = args.dates.filter(isIsoDate).sort();

  // Los cheques propios físicos no guardan la cuenta (solo los e-cheq): entran también los sin cuenta.
  const checks = await db.check.findMany({
    where: { companyId, type: 'OWN', status: 'DELIVERED', OR: [{ bankAccountId }, { bankAccountId: null }] },
    select: { id: true, checkNumber: true, amount: true },
  });
  const ownChecks = checks.map((c) => ({ id: c.id, checkNumber: c.checkNumber, amount: Number(c.amount) }));
  if (dates.length === 0) return { candidates: [], ownChecks };

  // Un día más de cada lado por movimientos viejos guardados en medianoche UTC; el cruce filtra exacto.
  const margin = MATCH_WINDOW_DAYS + 1;
  const movements = await db.bankMovement.findMany({
    where: {
      companyId,
      bankAccountId,
      date: {
        gte: moment(parseImportedDate(dates[0])).subtract(margin, 'days').toDate(),
        lt: moment(parseImportedDate(dates[dates.length - 1])).add(margin + 1, 'days').toDate(),
      },
    },
    select: {
      id: true,
      type: true,
      amount: true,
      date: true,
      description: true,
      reference: true,
      statementId: true,
      receipt: { select: { fullNumber: true } },
      paymentOrder: { select: { fullNumber: true } },
      check: { select: { id: true, type: true, status: true } },
    },
  });

  const candidates = movements.map((m): StatementCandidate => {
    const amount = Number(m.amount);
    const date = toIsoDate(m.date);
    return {
      id: m.id,
      date,
      amount: isIncomeBankMovementType(m.type) ? amount : -amount,
      reference: m.reference,
      statementId: m.statementId,
      label:
        m.receipt?.fullNumber ?? m.paymentOrder?.fullNumber ?? `${moment(date, ISO).format('DD/MM/YYYY')} ${m.description}`,
      thirdPartyCheckId: m.check?.type === 'THIRD_PARTY' && m.check.status === 'DEPOSITED' ? m.check.id : null,
    };
  });
  return { candidates, ownChecks };
}

const digits = (value: string | null) => value?.replace(/\D/g, '') ?? '';

/**
 * La cuenta leída no es la abierta. El CBU, si figura en los dos lados, decide; si no, el número
 * (los bancos lo imprimen con o sin sucursal y dígito: alcanza con que uno contenga al otro).
 */
function isAccountMismatch(
  read: Pick<MergedStatementHeader, 'accountNumber' | 'cbu'>,
  account: { accountNumber: string; cbu: string | null }
): boolean {
  const readCbu = digits(read.cbu);
  const ownCbu = digits(account.cbu);
  if (readCbu && ownCbu) return readCbu !== ownCbu;
  const readNumber = digits(read.accountNumber);
  const ownNumber = digits(account.accountNumber);
  if (readNumber && ownNumber) return !(readNumber.includes(ownNumber) || ownNumber.includes(readNumber));
  return false;
}

/** Por tipo de movimiento, la contrapartida del último movimiento de la cuenta con asiento propio. */
async function lastUsedAccounts(
  companyId: string,
  account: { id: string; accountId: string | null },
  types: BankMovementType[]
): Promise<Map<BankMovementType, string>> {
  // Un findFirst por tipo: sin nativeDistinct, `distinct` traería todos los movimientos con asiento.
  const latest = await Promise.all(
    types.map((type) =>
      prisma.bankMovement.findFirst({
        where: { companyId, bankAccountId: account.id, type, journalEntryId: { not: null } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        select: {
          journalEntry: {
            select: { lines: { select: { accountId: true, account: { select: { isActive: true, isLeaf: true } } } } },
          },
        },
      })
    )
  );
  const result = new Map<BankMovementType, string>();
  types.forEach((type, index) => {
    const counterpart = latest[index]?.journalEntry?.lines.find(
      (line) => line.accountId !== account.accountId && line.account.isActive && line.account.isLeaf
    );
    if (counterpart) result.set(type, counterpart.accountId);
  });
  return result;
}

/** Para cada renglón ambiguo, los candidatos que siguen libres (los ya tomados por un resumen no se ofrecen). */
function buildAmbiguousOptions(
  rows: MergedStatementRow[],
  matches: Record<string, RowMatch>,
  candidates: StatementCandidate[]
): Record<string, AmbiguousOption[]> {
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const options: Record<string, AmbiguousOption[]> = {};
  for (const { key } of rows) {
    const match = matches[key];
    if (match.kind !== 'AMBIGUOUS') continue;
    options[key] = match.movementIds.flatMap((id) => {
      const candidate = byId.get(id);
      if (!candidate || candidate.statementId) return [];
      return [{ movementId: id, label: candidate.label, date: candidate.date, amount: candidate.amount }];
    });
  }
  return options;
}

const isIncomeAmount = (amount: number | null) => (amount ?? 0) >= 0;

/** Une las hojas, controla el saldo, cruza contra la cuenta y sugiere qué hacer con cada renglón. */
export async function buildStatementReview(companyId: string, input: StatementReviewInput): Promise<StatementReview> {
  const parsed = statementReviewInputSchema.safeParse(input);
  if (!parsed.success) throw new UserFacingError(firstIssueMessage(parsed.error));
  const { bankAccountId, pages } = parsed.data;

  const account = await prisma.bankAccount.findFirst({
    where: { id: bankAccountId, companyId },
    select: { id: true, accountNumber: true, cbu: true, currency: true, accountId: true },
  });
  if (!account) throw new UserFacingError('Cuenta bancaria no encontrada');

  const statement = mergeStatementPages(pages);
  const { header, rows } = statement;
  const balance = checkStatementBalance({
    openingBalance: header.openingBalance,
    closingBalance: header.closingBalance,
    rows,
  });

  const { candidates, ownChecks } = await loadStatementCandidates(prisma, {
    companyId,
    bankAccountId,
    dates: [header.periodFrom, header.periodTo, ...rows.map((row) => row.date)],
  });
  const matches = matchStatementRows(rows, candidates, ownChecks);

  const proposals = rows.map((row) => {
    const destination = suggestDestination(row);
    const movementType = suggestMovementType(row);
    // Las órdenes de pago y los recibos son en pesos: en otra moneda no se proponen. Tampoco un destino
    // que el tipo sugerido no admite (la misma regla que aplica el servidor al guardar).
    const documentInOtherCurrency =
      account.currency !== 'ARS' && (destination === 'PAYMENT_ORDER' || destination === 'RECEIPT');
    const fitsType = row.amount === null || allowedDestinationsFor(row.amount, movementType).includes(destination);
    return { row, destination: documentInOtherCurrency || !fitsType ? 'NONE' : destination, movementType };
  });

  // Solo hace falta para lo que se va a crear: renglones nuevos o débitos de cheque no encontrados.
  const newTypes = proposals
    .filter(({ row }) => ['NEW', 'OWN_CHECK_NOT_FOUND'].includes(matches[row.key].kind))
    .map((p) => p.movementType);
  const [accounts, parties] = await Promise.all([
    lastUsedAccounts(companyId, account, [...new Set(newTypes)]),
    suggestPartiesByTaxId(
      companyId,
      rows.map((row) => ({
        id: row.key,
        taxId: row.counterpartyTaxId,
        kind: isIncomeAmount(row.amount) ? ('CUSTOMER' as const) : ('SUPPLIER' as const),
      }))
    ),
  ]);

  return {
    statement,
    balance,
    accountMismatch: isAccountMismatch(header, account),
    ambiguousOptions: buildAmbiguousOptions(rows, matches, candidates),
    rows: proposals.map(({ row, destination, movementType }) => ({
      ...row,
      match: matches[row.key],
      destination,
      movementType,
      suggestedAccountId: accounts.get(movementType) ?? null,
      suggestedPartyId: parties.get(row.key) ?? null,
    })),
  };
}
