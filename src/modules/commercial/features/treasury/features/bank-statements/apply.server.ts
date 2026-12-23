import 'server-only';

import moment from 'moment';

import { Prisma } from '@/generated/prisma/client';
import type { BankMovementType } from '@/generated/prisma/enums';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';
import { parseImportedDate } from '@/shared/utils/import-dates';

import { buildMovementRowUsage } from '../../shared/bank-movement-usage/row-usage';
import { MATCH_WINDOW_DAYS } from '../../shared/bank-movement-usage/rules';
import type { MovementDocumentKind, MovementPrefill } from '../../shared/bank-movement-usage/types';
import {
  createJournalEntryForBankMovement,
  type PrismaTransactionClient,
} from '../bank-movements/lib/journal-entry.server';
import { isIncomeBankMovementType } from '../bank-movements/lib/movement-direction';
import { suggestPartiesByTaxId } from '../bank-movements/lib/suggest-party.server';
import { checkStatementBalance } from './lib/balance';
import { allowedDestinations, allowedMovementTypes, documentDestinationAllowed } from './lib/destination';
import { matchStatementRows } from './lib/match';
import type { MergedStatementRow } from './lib/types';
import { loadStatementCandidates, type StatementCandidate, type StatementCandidates } from './review.server';
import { isStatementKey, statementFolder } from './statement-file.server';
import { applyStatementInputSchema, firstIssueMessage, type ApplyRow, type ApplyStatementInput } from './validators';

export const STATEMENT_CHANGED_MESSAGE =
  'Los movimientos de la cuenta cambiaron mientras revisabas. Actualizá el resumen.';
const BALANCE_MISMATCH_MESSAGE = 'El saldo del resumen no cierra: confirmá la diferencia antes de aplicar.';

/** Un resumen grande crea cientos de movimientos y asientos: más que los 5 s por defecto. */
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

export interface PendingStatementMovement {
  id: string;
  date: Date;
  description: string;
  amount: number;
  kind: MovementDocumentKind;
  prefill: MovementPrefill;
}

export interface AppliedStatement {
  statementId: string;
  reconciled: number;
  created: number;
  withoutEntry: number;
  systemBalance: number;
  statementBalance: number | null;
  pending: PendingStatementMovement[];
}

interface ApplyContext {
  companyId: string;
  userId: string;
}

type AppliedAction = Exclude<ApplyRow['action'], { kind: 'SKIP' }>;
/** Renglón que se aplica: con fecha e importe (el esquema lo exige para todo lo que no es SKIP). */
type AppliedRow = Omit<ApplyRow, 'date' | 'amount' | 'action'> & { date: string; amount: number; action: AppliedAction };

const isApplied = (row: ApplyRow): row is AppliedRow =>
  row.action.kind !== 'SKIP' && row.date !== null && row.amount !== null;

const cents = (value: number) => Math.round(value * 100);
const changed = () => new UserFacingError(STATEMENT_CHANGED_MESSAGE);
const rowLabel = (row: AppliedRow) => `${moment(row.date, 'YYYY-MM-DD').format('DD/MM/YYYY')} ${row.description}`;

/** Tipo y destino de un renglón nuevo, contra el sentido del importe (la pantalla no es la garantía). */
function checkNewRow(row: AppliedRow): void {
  if (row.action.kind !== 'NEW') return;
  const { type, destination } = row.action;
  const sense = row.amount > 0 ? 'ingreso' : 'egreso';
  const fail = (message: string) => new UserFacingError(`${message} (${rowLabel(row)})`);

  if (!allowedMovementTypes(row.amount).includes(type)) {
    throw fail(`El tipo de movimiento no corresponde a un ${sense}`);
  }
  if (!allowedDestinations(row.amount).includes(destination)) {
    throw fail(`El destino no corresponde a un ${sense}`);
  }
  if (!documentDestinationAllowed(destination, type)) {
    throw fail(
      destination === 'PAYMENT_ORDER'
        ? 'Solo los egresos (extracción, transferencia enviada o débito) pueden generar una orden de pago'
        : 'Solo los ingresos (depósito o transferencia recibida) pueden generar un recibo'
    );
  }
}

/** Un error para el usuario al registrar un renglón (período cerrado, cuenta no imputable) dice cuál es. */
async function withRowLabel<T>(row: AppliedRow, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof UserFacingError) throw new UserFacingError(`${rowLabel(row)}: ${error.message}`);
    throw error;
  }
}

/**
 * Saldo inicial + todos los renglones (también los omitidos) contra el final. Si no cierra, hay que
 * confirmarlo. Sin alguno de los saldos o con un importe sin leer no hay cómo controlarlo.
 */
function checkBalance(input: ApplyStatementInput): void {
  if (input.balanceConfirmed) return;
  const balance = checkStatementBalance({
    openingBalance: input.header.openingBalance,
    closingBalance: input.header.closingBalance,
    rows: input.rows.map((row) => ({ amount: row.amount, balance: null })),
  });
  if (balance.status === 'MISMATCH') throw new UserFacingError(BALANCE_MISMATCH_MESSAGE);
}

/** Posición del renglón en el resumen, de su clave "p{hoja}-l{línea}": el cruce la usa para el orden. */
function positionOf(key: string, index: number): { page: number; line: number } {
  const match = /^p(\d+)-l(\d+)$/.exec(key);
  return match ? { page: Number(match[1]), line: Number(match[2]) } : { page: 0, line: index };
}

const asMergedRow = (row: ApplyRow, index: number): MergedStatementRow => ({
  key: row.key,
  ...positionOf(row.key, index),
  date: row.date,
  description: row.description,
  reference: row.reference,
  amount: row.amount,
  balance: null,
  counterpartyTaxId: row.counterpartyTaxId,
  checkNumber: null,
  kind: 'OTHER',
  problems: [],
});

/**
 * Vuelve a cruzar el resumen completo contra la base. Cada conciliación tiene que seguir libre, con el
 * mismo importe y sentido y dentro de la ventana; cada cheque propio, entregado y del mismo importe.
 * El cruce de todos los renglones (también los omitidos, que se quedan con lo que ya estaba cargado:
 * dos comisiones iguales, una en un resumen anterior) se repite y ningún renglón nuevo puede cruzar
 * ahora con un movimiento. Cualquier diferencia: no se aplica nada.
 */
function verifyDecisions(
  rows: ApplyRow[],
  { candidates, ownChecks }: StatementCandidates
): Map<string, StatementCandidate> {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const checksById = new Map(ownChecks.map((c) => [c.id, c]));
  const linked = new Set<string>();
  const usedChecks = new Set<string>();

  for (const row of rows.filter(isApplied)) {
    const { action } = row;
    if (action.kind === 'LINK') {
      const candidate = byId.get(action.movementId);
      const days = candidate
        ? Math.abs(moment(row.date, 'YYYY-MM-DD').diff(moment(candidate.date, 'YYYY-MM-DD'), 'days'))
        : Infinity;
      if (
        !candidate ||
        candidate.statementId !== null ||
        linked.has(candidate.id) ||
        cents(candidate.amount) !== cents(row.amount) ||
        days > MATCH_WINDOW_DAYS
      ) {
        throw changed();
      }
      linked.add(candidate.id);
    } else if (action.kind === 'OWN_CHECK') {
      const check = checksById.get(action.checkId);
      if (!check || usedChecks.has(check.id) || row.amount >= 0 || cents(check.amount) !== cents(-row.amount)) {
        throw changed();
      }
      usedChecks.add(check.id);
    }
  }

  // Sin cheques propios: lo que no cruza con un movimiento queda NEW, que es lo que se espera de un
  // renglón nuevo o de un débito de cheque propio.
  const rematch = matchStatementRows(rows.map(asMergedRow), candidates, []);
  const stillNew = (key: string) => ['NEW', 'OWN_CHECK_NOT_FOUND'].includes(rematch[key]?.kind ?? '');
  if (rows.some((row) => (row.action.kind === 'NEW' || row.action.kind === 'OWN_CHECK') && !stillNew(row.key))) {
    throw changed();
  }

  return byId;
}

/** Bloquea la cuenta hasta el fin de la transacción: dos aplicaciones a la vez no se pisan. */
async function lockAccount(tx: PrismaTransactionClient, companyId: string, bankAccountId: string) {
  await tx.$queryRaw`SELECT id FROM bank_accounts WHERE id = ${bankAccountId}::uuid AND company_id = ${companyId}::uuid FOR UPDATE`;
  const account = await tx.bankAccount.findFirst({
    where: { id: bankAccountId, companyId, status: 'ACTIVE' },
    select: {
      id: true,
      bankName: true,
      accountNumber: true,
      accountId: true,
      currency: true,
      company: { select: { name: true } },
    },
  });
  if (!account) throw new UserFacingError('Cuenta bancaria no encontrada o inactiva');
  return account;
}

/** Cuenta contable del banco, si algún renglón genera asiento; valida también las contrapartidas. */
async function checkEntryAccounts(
  tx: PrismaTransactionClient,
  companyId: string,
  bankLedgerAccountId: string | null,
  rows: AppliedRow[]
): Promise<string | null> {
  const counterparts = new Set<string>();
  for (const row of rows) {
    if (row.action.kind === 'NEW' && row.action.destination === 'ACCOUNT' && row.action.accountId) {
      counterparts.add(row.action.accountId);
    }
  }
  if (counterparts.size === 0) return null;
  if (!bankLedgerAccountId) throw new UserFacingError('La cuenta bancaria no tiene cuenta contable asociada');
  for (const id of counterparts) {
    const found = await tx.account.findFirst({ where: { id, companyId, isActive: true }, select: { id: true } });
    if (!found) throw new UserFacingError('Cuenta contable no encontrada o inactiva');
  }
  return bankLedgerAccountId;
}

const isoToDate = (value: string | null) =>
  value && moment(value, 'YYYY-MM-DD', true).isValid() ? parseImportedDate(value) : null;
const toDecimal = (value: number | null) => (value === null ? null : new Prisma.Decimal(value.toFixed(2)));

interface PendingDraft {
  id: string;
  date: Date;
  description: string;
  amount: number;
  type: BankMovementType;
  kind: MovementDocumentKind;
  counterpartyTaxId: string | null;
}

/**
 * Aplica el resumen revisado en una sola transacción: crea el resumen, concilia lo ya registrado,
 * registra los débitos de cheques propios y los movimientos nuevos, y actualiza el saldo. Si algo
 * cambió desde la revisión, no aplica nada. El permiso lo verifica la action.
 */
export async function applyStatementForCompany(
  ctx: ApplyContext,
  rawInput: ApplyStatementInput
): Promise<AppliedStatement> {
  const parsed = applyStatementInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new UserFacingError(firstIssueMessage(parsed.error));
  const input = parsed.data;
  const applied = input.rows.filter(isApplied);
  if (applied.length === 0) throw new UserFacingError('No hay renglones para aplicar');
  applied.forEach(checkNewRow);
  checkBalance(input);

  const { companyId, userId } = ctx;
  const outcome = await prisma.$transaction(async (tx) => {
    const account = await lockAccount(tx, companyId, input.bankAccountId);
    if (!isStatementKey(input.uploadKey, statementFolder(account.company.name, account.accountNumber))) {
      throw new UserFacingError('El archivo del resumen no es de esta cuenta. Volvé a subirlo.');
    }

    const documentRow = applied.find(
      (row) => row.action.kind === 'NEW' && (row.action.destination === 'PAYMENT_ORDER' || row.action.destination === 'RECEIPT')
    );
    if (documentRow && account.currency !== 'ARS') {
      throw new UserFacingError('Solo se pueden usar movimientos de cuentas en pesos');
    }
    const bankLedgerAccountId = await checkEntryAccounts(tx, companyId, account.accountId, applied);

    const alreadyApplied = await tx.bankStatement.findFirst({
      where: { companyId, fileKey: input.uploadKey },
      select: { id: true },
    });
    if (alreadyApplied) throw changed();

    const loaded = await loadStatementCandidates(tx, {
      companyId,
      bankAccountId: account.id,
      dates: [input.header.periodFrom, input.header.periodTo, ...input.rows.map((row) => row.date)],
    });
    const candidates = verifyDecisions(input.rows, loaded);

    const statement = await tx.bankStatement.create({
      data: {
        companyId,
        bankAccountId: account.id,
        periodFrom: isoToDate(input.header.periodFrom),
        periodTo: isoToDate(input.header.periodTo),
        openingBalance: toDecimal(input.header.openingBalance),
        closingBalance: toDecimal(input.header.closingBalance),
        balanceConfirmed: input.balanceConfirmed,
        fileKey: input.uploadKey,
        fileName: input.fileName,
        createdBy: userId,
      },
      select: { id: true },
    });

    const now = new Date();
    const reconcile = { statementId: statement.id, reconciled: true, reconciledAt: now, reconciledBy: userId };
    let delta = new Prisma.Decimal(0);
    let reconciled = 0;
    let created = 0;
    let withoutEntry = 0;
    const pending: PendingDraft[] = [];

    for (const row of applied) {
      const { action } = row;
      const date = parseImportedDate(row.date) as Date; // validada por el esquema
      const amount = new Prisma.Decimal(Math.abs(row.amount).toFixed(2));
      const base = {
        companyId,
        bankAccountId: account.id,
        amount,
        date,
        description: row.description,
        reference: row.reference,
        counterpartyTaxId: row.counterpartyTaxId,
        ...reconcile,
        createdBy: userId,
      };

      if (action.kind === 'LINK') {
        // Ya registrado: se concilia y se vincula; el saldo no cambia.
        const linked = await tx.bankMovement.updateMany({
          where: { id: action.movementId, companyId, bankAccountId: account.id, statementId: null },
          data: reconcile,
        });
        if (linked.count !== 1) throw changed();
        const checkId = candidates.get(action.movementId)?.thirdPartyCheckId;
        if (checkId) {
          // Depósito de un cheque de terceros: queda acreditado, como en "Acreditar".
          await tx.check.updateMany({
            where: { id: checkId, companyId, type: 'THIRD_PARTY', status: 'DEPOSITED' },
            data: { status: 'CLEARED', clearedAt: now },
          });
        }
        reconciled++;
        continue;
      }

      if (action.kind === 'OWN_CHECK') {
        // Débito de un cheque propio: la orden de pago ya lo contabilizó, no lleva asiento.
        const movement = await tx.bankMovement.create({
          data: { ...base, type: 'DEBIT', journalEntryId: null, pendingDocument: null },
          select: { id: true },
        });
        const cashed = await tx.check.updateMany({
          where: { id: action.checkId, companyId, type: 'OWN', status: 'DELIVERED' },
          data: { status: 'CASHED', bankMovementId: movement.id, bankAccountId: account.id },
        });
        if (cashed.count !== 1) throw changed();
        delta = delta.sub(amount);
        created++;
        continue;
      }

      const isIncome = isIncomeBankMovementType(action.type);
      let journalEntryId: string | null = null;
      if (action.destination === 'ACCOUNT' && action.accountId && bankLedgerAccountId) {
        const counterpartAccountId = action.accountId;
        const entry = await withRowLabel(row, () =>
          createJournalEntryForBankMovement(
            {
              companyId,
              date,
              description: row.description,
              amount: amount.toNumber(),
              isIncome,
              bankAccountId: bankLedgerAccountId,
              counterpartAccountId,
              bankName: account.bankName,
              accountNumber: account.accountNumber,
            },
            tx
          )
        );
        if (!entry) throw new UserFacingError('Falta la configuración contable de la empresa');
        journalEntryId = entry.id;
      }
      const pendingDocument =
        action.destination === 'PAYMENT_ORDER' || action.destination === 'RECEIPT' ? action.destination : null;
      const movement = await tx.bankMovement.create({
        data: { ...base, type: action.type, journalEntryId, pendingDocument },
        select: { id: true },
      });
      delta = isIncome ? delta.add(amount) : delta.sub(amount);
      created++;
      if (pendingDocument) {
        pending.push({
          id: movement.id,
          date,
          description: row.description,
          amount: amount.toNumber(),
          type: action.type,
          kind: pendingDocument,
          counterpartyTaxId: row.counterpartyTaxId,
        });
      } else if (!journalEntryId) {
        withoutEntry++;
      }
    }

    const updated = await tx.bankAccount.update({
      where: { id: account.id },
      data: { balance: { increment: delta } },
      select: { balance: true },
    });

    return {
      statementId: statement.id,
      reconciled,
      created,
      withoutEntry,
      systemBalance: Number(updated.balance),
      currency: account.currency,
      bankAccountId: account.id,
      pending,
    };
  }, TRANSACTION_OPTIONS);

  logger.info('Resumen bancario aplicado', {
    data: {
      companyId,
      userId,
      bankAccountId: outcome.bankAccountId,
      statementId: outcome.statementId,
      reconciled: outcome.reconciled,
      created: outcome.created,
      withoutEntry: outcome.withoutEntry,
      pending: outcome.pending.length,
    },
  });

  return {
    statementId: outcome.statementId,
    reconciled: outcome.reconciled,
    created: outcome.created,
    withoutEntry: outcome.withoutEntry,
    systemBalance: outcome.systemBalance,
    statementBalance: input.header.closingBalance,
    pending: await describePending(companyId, outcome.bankAccountId, outcome.currency, outcome.pending),
  };
}

/** Lo que falta generar, con los datos para abrir la orden de pago o el recibo. Ya está aplicado: no falla. */
async function describePending(
  companyId: string,
  bankAccountId: string,
  currency: string,
  drafts: PendingDraft[]
): Promise<PendingStatementMovement[]> {
  let parties = new Map<string, string>();
  try {
    parties = await suggestPartiesByTaxId(
      companyId,
      drafts.map((d) => ({ id: d.id, taxId: d.counterpartyTaxId, kind: d.kind === 'RECEIPT' ? 'CUSTOMER' : 'SUPPLIER' }))
    );
  } catch (error) {
    logger.warn('No se pudo sugerir proveedor o cliente de los movimientos del resumen', {
      data: { companyId, error: describeError(error) },
    });
  }

  return drafts.map((d) => ({
    id: d.id,
    date: d.date,
    description: d.description,
    amount: d.amount,
    kind: d.kind,
    prefill: buildMovementRowUsage({
      id: d.id,
      bankAccountId,
      amount: d.amount,
      date: d.date,
      description: d.description,
      type: d.type,
      currency,
      paymentOrderId: null,
      receiptId: null,
      hasCheck: false,
      reservedBy: null,
      internalTransfer: false,
      ownEntryNumber: null,
      pendingDocument: d.kind,
      suggestedPartyId: parties.get(d.id) ?? null,
    }).prefill,
  }));
}
