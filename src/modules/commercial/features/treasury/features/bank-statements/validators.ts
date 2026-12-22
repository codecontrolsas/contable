import moment from 'moment';
import { z } from 'zod';

import { BankMovementType } from '@/generated/prisma/enums';
import { MAX_STATEMENT_PAGES } from '@/shared/lib/document-ai/limits';
import { STATEMENT_ROW_KINDS } from '@/shared/lib/document-ai/statement-schema';

// Sin dependencias del servidor: la pantalla importa los tipos de entrada.

/** Renglones máximos por hoja que se aceptan del cliente (una hoja real tiene bastante menos). */
const MAX_ROWS_PER_PAGE = 500;

const amountSchema = z.number().finite();
const nullableText = z.string().max(500).nullable();

const statementRowReadSchema = z.object({
  page: z.number().int().min(1).max(MAX_STATEMENT_PAGES),
  line: z.number().int().min(0),
  dateText: z.string().max(100),
  description: z.string().max(1000),
  reference: nullableText,
  amount: amountSchema.nullable(),
  balance: amountSchema.nullable(),
  counterpartyTaxId: z.string().max(50).nullable(),
  checkNumber: z.string().max(50).nullable(),
  kind: z.enum(STATEMENT_ROW_KINDS),
});

const statementHeaderReadSchema = z.object({
  bankName: nullableText,
  accountNumber: z.string().max(100).nullable(),
  cbu: z.string().max(100).nullable(),
  periodFrom: z.string().max(50).nullable(),
  periodTo: z.string().max(50).nullable(),
  openingBalance: amountSchema.nullable(),
  closingBalance: amountSchema.nullable(),
});

/** Hojas leídas que manda la pantalla para armar la revisión. */
export const statementReviewInputSchema = z.object({
  bankAccountId: z.string().min(1, 'Falta la cuenta bancaria'),
  pages: z
    .array(
      z.object({
        page: z.number().int().min(1).max(MAX_STATEMENT_PAGES),
        header: statementHeaderReadSchema,
        rows: z.array(statementRowReadSchema).max(MAX_ROWS_PER_PAGE),
      })
    )
    .min(1, 'No hay hojas leídas')
    .max(MAX_STATEMENT_PAGES, `El resumen tiene más de ${MAX_STATEMENT_PAGES} hojas`),
});

export type StatementReviewInput = z.infer<typeof statementReviewInputSchema>;

/** Pedido de lectura de una hoja del archivo ya subido. */
export const readStatementPageInputSchema = z
  .object({
    bankAccountId: z.string().min(1),
    uploadKey: z.string().min(1).max(500),
    pageIndex: z.number().int().min(0),
    totalPages: z.number().int().min(1).max(MAX_STATEMENT_PAGES),
    alternative: z.enum(['anthropic', 'anthropic-backup']).optional(),
  })
  .refine((input) => input.pageIndex < input.totalPages, { message: 'La hoja pedida no existe' });

export type ReadStatementPageInput = z.infer<typeof readStatementPageInputSchema>;

const DATE_MESSAGE = 'Hay un renglón sin fecha válida: corregila antes de aplicar';
const AMOUNT_MESSAGE = 'Hay un renglón sin importe: corregilo antes de aplicar';

const isoDate = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && moment(value, 'YYYY-MM-DD', true).isValid(), {
    message: DATE_MESSAGE,
  });

const rowDestinationSchema = z.enum(['ACCOUNT', 'PAYMENT_ORDER', 'RECEIPT', 'NONE']);

const applyRowActionSchema = z.discriminatedUnion('kind', [
  /** Renglón que no se aplica (sin tildar o ya cargado en otro resumen): solo cuenta para el saldo y el cruce. */
  z.object({ kind: z.literal('SKIP') }),
  z.object({ kind: z.literal('LINK'), movementId: z.string().min(1) }),
  z.object({ kind: z.literal('OWN_CHECK'), checkId: z.string().min(1) }),
  z.object({
    kind: z.literal('NEW'),
    type: z.enum(BankMovementType),
    destination: rowDestinationSchema,
    accountId: z.string().min(1).nullable(),
  }),
]);

/**
 * Un renglón del resumen. Los omitidos (SKIP) pueden venir sin fecha o importe leídos; los que se
 * aplican, no: hay que corregirlos antes.
 */
const applyRowSchema = z
  .object({
    key: z.string().min(1).max(50),
    date: isoDate.nullable(),
    description: z.string().trim().max(1000),
    reference: z.string().max(500).nullable(),
    amount: amountSchema.nullable(),
    counterpartyTaxId: z.string().max(50).nullable(),
    action: applyRowActionSchema,
  })
  .superRefine((row, ctx) => {
    if (row.action.kind === 'SKIP') return;
    if (row.date === null) ctx.addIssue({ code: 'custom', path: ['date'], message: DATE_MESSAGE });
    if (row.amount === null || Math.round(row.amount * 100) === 0) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: AMOUNT_MESSAGE });
    }
    if (!row.description) ctx.addIssue({ code: 'custom', path: ['description'], message: 'Hay un renglón sin descripción' });
  });

/**
 * El resumen revisado: van TODOS los renglones unidos, los que no se aplican como SKIP (sin tildar o
 * ya cargados en otro resumen), así el servidor controla el saldo y repite el cruce completos.
 */
export const applyStatementInputSchema = z.object({
  bankAccountId: z.string().min(1, 'Falta la cuenta bancaria'),
  uploadKey: z.string().min(1).max(500),
  fileName: z.string().trim().min(1).max(255),
  header: z.object({
    periodFrom: z.string().max(50).nullable(),
    periodTo: z.string().max(50).nullable(),
    openingBalance: amountSchema.nullable(),
    closingBalance: amountSchema.nullable(),
  }),
  balanceConfirmed: z.boolean(),
  rows: z
    .array(applyRowSchema)
    .min(1, 'No hay renglones para aplicar')
    .max(MAX_STATEMENT_PAGES * MAX_ROWS_PER_PAGE)
    .refine((rows) => new Set(rows.map((row) => row.key)).size === rows.length, {
      message: 'Hay renglones repetidos',
    }),
});

export type ApplyStatementInput = z.infer<typeof applyStatementInputSchema>;
export type ApplyRow = ApplyStatementInput['rows'][number];

/** Primer mensaje de validación, apto para el usuario. */
export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Los datos del resumen no son válidos';
}
