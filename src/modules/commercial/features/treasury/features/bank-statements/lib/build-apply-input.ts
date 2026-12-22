import type { BankMovementType } from '@/generated/prisma/enums';

import type { ReviewRow, StatementReview } from '../review.server';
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

/** El renglón no se puede aplicar: tiene un problema de lectura o ya está en otro resumen. */
export const isRowLocked = (row: ReviewRow) =>
  row.problems.length > 0 || row.match.kind === 'ALREADY_IN_STATEMENT';

/** Propuesta inicial: todo tildado salvo lo bloqueado y lo ambiguo (hasta que se elija). */
export function defaultRowEdits(review: StatementReview): Record<string, RowEdit> {
  return Object.fromEntries(
    review.rows.map((row) => [
      row.key,
      {
        checked: !isRowLocked(row) && row.match.kind !== 'AMBIGUOUS',
        movementType: row.movementType,
        destination: row.destination,
        accountId: row.suggestedAccountId,
        chosenMovementId: null,
      } satisfies RowEdit,
    ])
  );
}

function actionFor(row: ReviewRow, edit: RowEdit): ApplyRow['action'] {
  if (isRowLocked(row) || !edit.checked) return { kind: 'SKIP' };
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
      action: actionFor(row, edits[row.key]),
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
      const action = actionFor(row, edit);
      return action.kind === 'NEW' && action.destination === 'ACCOUNT' && !action.accountId;
    })
    .map((row) => row.key);
}
