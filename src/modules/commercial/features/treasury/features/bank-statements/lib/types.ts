import type { StatementRowRead } from '@/shared/lib/document-ai/statement-schema';

export type RowProblem = 'DATE' | 'AMOUNT';

/** Renglón del resumen ya unido: fecha normalizada (YYYY-MM-DD) y problemas a corregir antes de aplicar. */
export interface MergedStatementRow extends Omit<StatementRowRead, 'dateText'> {
  /** "p{page}-l{line}" */
  key: string;
  /** YYYY-MM-DD, null si no se pudo leer */
  date: string | null;
  problems: RowProblem[];
}

export interface MergedStatementHeader {
  bankName: string | null;
  accountNumber: string | null;
  cbu: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
}

export interface MergedStatement {
  header: MergedStatementHeader;
  rows: MergedStatementRow[];
}
