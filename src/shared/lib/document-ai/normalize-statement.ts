import { normalizeCuit, parseAmount } from './normalize';
import type {
  RawStatementPage,
  ReadStatementPage,
  StatementHeaderRead,
  StatementRowRead,
} from './statement-schema';

const textOrNull = (raw: string | null): string | null => raw?.trim() || null;

const amountOrNull = (raw: string | null): number | null => (raw === null ? null : parseAmount(raw));

function digitsOrNull(raw: string | null): string | null {
  return raw?.replace(/\D/g, '') || null;
}

function normalizeHeader(raw: RawStatementPage): StatementHeaderRead {
  return {
    bankName: textOrNull(raw.bankName),
    accountNumber: textOrNull(raw.accountNumber),
    cbu: digitsOrNull(raw.cbu),
    periodFrom: textOrNull(raw.periodFrom),
    periodTo: textOrNull(raw.periodTo),
    openingBalance: amountOrNull(raw.openingBalance),
    closingBalance: amountOrNull(raw.closingBalance),
  };
}

function normalizeRow(
  raw: RawStatementPage['rows'][number],
  page: number,
  line: number
): StatementRowRead {
  return {
    page,
    line,
    dateText: raw.date.trim(),
    description: raw.description.trim(),
    reference: textOrNull(raw.reference),
    amount: parseAmount(raw.amount),
    balance: amountOrNull(raw.balance),
    counterpartyTaxId: raw.counterpartyTaxId === null ? null : normalizeCuit(raw.counterpartyTaxId),
    checkNumber: textOrNull(raw.checkNumber),
    kind: raw.kind,
  };
}

/** Pasa la lectura del modelo a datos validados. `page` es 1-based. */
export function normalizeStatementPage(raw: RawStatementPage, page: number): ReadStatementPage {
  return {
    page,
    header: normalizeHeader(raw),
    rows: raw.rows.map((row, line) => normalizeRow(row, page, line)),
  };
}
