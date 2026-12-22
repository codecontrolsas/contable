import { z } from 'zod';

// Sin dependencias del servidor: los tipos de lectura los importa también la pantalla.

export const STATEMENT_ROW_KINDS = [
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'DEPOSIT',
  'WITHDRAWAL',
  'DEBIT',
  'FEE',
  'TAX',
  'INTEREST',
  'CHECK_DEPOSIT',
  'CHECK_DEBIT',
  'OTHER',
] as const;

export type StatementRowKind = (typeof STATEMENT_ROW_KINDS)[number];

/**
 * Lo que devuelve el modelo para una hoja: textos tal como están impresos. Lo que no está en la
 * hoja va en null.
 */
export const rawStatementPageSchema = z.object({
  bankName: z.string().nullable(),
  accountNumber: z.string().nullable(),
  cbu: z.string().nullable(),
  periodFrom: z.string().nullable(),
  periodTo: z.string().nullable(),
  openingBalance: z.string().nullable(),
  closingBalance: z.string().nullable(),
  rows: z.array(
    z.object({
      date: z.string(),
      description: z.string(),
      reference: z.string().nullable(),
      amount: z.string(),
      balance: z.string().nullable(),
      counterpartyTaxId: z.string().nullable(),
      checkNumber: z.string().nullable(),
      kind: z.enum(STATEMENT_ROW_KINDS),
    })
  ),
});

export type RawStatementPage = z.infer<typeof rawStatementPageSchema>;

/** Renglón leído: `null` = no se leyó o no es válido. `line` es el índice dentro de la hoja. */
export interface StatementRowRead {
  page: number;
  line: number;
  dateText: string;
  description: string;
  reference: string | null;
  amount: number | null;
  balance: number | null;
  counterpartyTaxId: string | null;
  checkNumber: string | null;
  kind: StatementRowKind;
}

export interface StatementHeaderRead {
  bankName: string | null;
  accountNumber: string | null;
  cbu: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
}

/** Una hoja leída. `page` es 1-based. */
export interface ReadStatementPage {
  page: number;
  header: StatementHeaderRead;
  rows: StatementRowRead[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const HEADER_KEYS = [
  'bankName',
  'accountNumber',
  'cbu',
  'periodFrom',
  'periodTo',
  'openingBalance',
  'closingBalance',
] as const;
const OPTIONAL_ROW_KEYS = ['reference', 'balance', 'counterpartyTaxId', 'checkNumber'] as const;

/**
 * Antes de validar la salida de MiniMax (que no garantiza el esquema): lo que falte y admite null
 * va en null. Sin `rows` o sin `kind` no se inventa nada: la validación falla, porque una respuesta
 * cortada no es una hoja sin movimientos (esa devuelve `rows: []`).
 */
export function fillMissingRawStatementFields(output: unknown): unknown {
  if (!isObject(output)) return output;
  const filled: Record<string, unknown> = { ...output };
  for (const key of HEADER_KEYS) filled[key] ??= null;
  if (Array.isArray(output.rows)) {
    filled.rows = output.rows.map((row: unknown) => {
      if (!isObject(row)) return row;
      const fixed: Record<string, unknown> = { ...row };
      for (const key of OPTIONAL_ROW_KEYS) fixed[key] ??= null;
      return fixed;
    });
  }
  return filled;
}
