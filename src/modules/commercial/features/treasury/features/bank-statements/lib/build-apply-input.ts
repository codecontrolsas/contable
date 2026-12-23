import type { BankMovementType } from '@/generated/prisma/enums';

import type { AmbiguousOption, ReviewRow, StatementReview } from '../review.server';
import type { ApplyRow, ApplyStatementInput } from '../validators';
import type { RowDestination } from './destination';

/** Lo que el usuario decide de cada renglón en la pantalla. */
export interface RowEdit {
  checked: boolean;
  movementType: BankMovementType;
  destination: RowDestination;
  accountId: string | null;
  /** Solo en renglones ambiguos: el movimiento elegido. */
  chosenMovementId: string | null;
}

/** Renglón ambiguo cuyos candidatos ya están todos en otro resumen: no queda nada libre para elegir. */
export const hasNoFreeOption = (row: ReviewRow, options: AmbiguousOption[] | undefined) =>
  row.match.kind === 'AMBIGUOUS' && (options?.length ?? 0) === 0;

/**
 * El renglón no se puede aplicar: tiene un problema de lectura, ya está en otro resumen o es ambiguo
 * sin opciones libres (se trata igual que "ya cargado en otro resumen"). `options`: las del renglón.
 */
export const isRowLocked = (row: ReviewRow, options: AmbiguousOption[] | undefined) =>
  row.problems.length > 0 || row.match.kind === 'ALREADY_IN_STATEMENT' || hasNoFreeOption(row, options);

/** Propuesta inicial: todo tildado salvo lo bloqueado y lo ambiguo (hasta que se elija). */
export function defaultRowEdits(review: StatementReview): Record<string, RowEdit> {
  return Object.fromEntries(
    review.rows.map((row) => [
      row.key,
      {
        checked: !isRowLocked(row, review.ambiguousOptions[row.key]) && row.match.kind !== 'AMBIGUOUS',
        movementType: row.movementType,
        destination: row.destination,
        accountId: row.suggestedAccountId,
        chosenMovementId: null,
      } satisfies RowEdit,
    ])
  );
}

function actionFor(row: ReviewRow, edit: RowEdit, options: AmbiguousOption[] | undefined): ApplyRow['action'] {
  if (isRowLocked(row, options) || !edit.checked) return { kind: 'SKIP' };
  const { match } = row;
  switch (match.kind) {
    case 'ALREADY_RECORDED':
      return { kind: 'LINK', movementId: match.movementId };
    case 'AMBIGUOUS':
      return edit.chosenMovementId ? { kind: 'LINK', movementId: edit.chosenMovementId } : { kind: 'SKIP' };
    case 'OWN_CHECK':
      return { kind: 'OWN_CHECK', checkId: match.checkId };
    case 'NEW':
    case 'OWN_CHECK_NOT_FOUND':
      return {
        kind: 'NEW',
        type: edit.movementType,
        destination: edit.destination,
        accountId: edit.destination === 'ACCOUNT' ? edit.accountId : null,
      };
    default:
      return { kind: 'SKIP' };
  }
}

/** Arma lo que recibe applyStatement: TODOS los renglones unidos; los no aplicados van como SKIP. */
export function buildApplyInput(args: {
  review: StatementReview;
  edits: Record<string, RowEdit>;
  bankAccountId: string;
  uploadKey: string;
  fileName: string;
  balanceConfirmed: boolean;
}): ApplyStatementInput {
  const { review, edits, bankAccountId, uploadKey, fileName, balanceConfirmed } = args;
  const { header } = review.statement;
  return {
    bankAccountId,
    uploadKey,
    fileName,
    header: {
      periodFrom: header.periodFrom,
      periodTo: header.periodTo,
      openingBalance: header.openingBalance,
      closingBalance: header.closingBalance,
    },
    balanceConfirmed,
    rows: review.rows.map((row) => ({
      key: row.key,
      date: row.date,
      description: row.description,
      reference: row.reference,
      amount: row.amount,
      counterpartyTaxId: row.counterpartyTaxId,
      action: actionFor(row, edits[row.key], review.ambiguousOptions[row.key]),
    })),
  };
}

export function summarizeApply(rows: ApplyRow[]): { reconciled: number; created: number } {
  let reconciled = 0;
  let created = 0;
  for (const { action } of rows) {
    if (action.kind === 'NEW') created += 1;
    else if (action.kind !== 'SKIP') reconciled += 1;
  }
  return { reconciled, created };
}

/** Renglones tildados que todavía no se pueden aplicar (nuevo con destino cuenta sin cuenta elegida). */
export function incompleteRows(review: StatementReview, edits: Record<string, RowEdit>): string[] {
  return review.rows
    .filter((row) => {
      const edit = edits[row.key];
      const action = actionFor(row, edit, review.ambiguousOptions[row.key]);
      return action.kind === 'NEW' && action.destination === 'ACCOUNT' && !action.accountId;
    })
    .map((row) => row.key);
}
