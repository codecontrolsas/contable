import { z } from 'zod';

/** Datos de la cabecera que se le pueden pedir al usuario que revise. */
export const REVIEW_FIELDS = [
  'supplier',
  'customer',
  'voucherType',
  'number',
  'issueDate',
  'dueDate',
  'cae',
  'currency',
  'perceptions',
  'total',
] as const;

export type ReviewField = (typeof REVIEW_FIELDS)[number];

const taxConditionSchema = z.enum([
  'RESPONSABLE_INSCRIPTO',
  'MONOTRIBUTISTA',
  'EXENTO',
  'NO_RESPONSABLE',
  'CONSUMIDOR_FINAL',
  'UNKNOWN',
]);

/**
 * Lo que devuelve el modelo: textos tal como están impresos, siempre presentes y con "" cuando no
 * se leen. Sin nulos ni opcionales, para no chocar con los límites de los esquemas de salida.
 */
export const rawInvoiceSchema = z.object({
  documentKind: z.enum(['INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE', 'RECEIPT', 'OTHER']),
  letter: z.enum(['A', 'B', 'C', 'M', 'E', 'OTHER']),
  pointOfSale: z.string(),
  number: z.string(),
  issueDate: z.string(),
  dueDate: z.string(),
  cae: z.string(),
  caeExpiryDate: z.string(),
  currency: z.enum(['ARS', 'USD', 'OTHER', 'UNKNOWN']),
  exchangeRate: z.string(),
  issuer: z.object({ name: z.string(), taxId: z.string(), taxCondition: taxConditionSchema }),
  recipient: z.object({ name: z.string(), taxId: z.string(), taxCondition: taxConditionSchema }),
  lines: z.array(
    z.object({
      code: z.string(),
      description: z.string(),
      quantity: z.string(),
      unitPrice: z.string(),
      subtotal: z.string(),
      vatRate: z.string(),
      lineType: z.enum(['TAXED', 'NON_TAXED', 'EXEMPT']),
      doubtful: z.boolean(),
    })
  ),
  perceptions: z.array(
    z.object({
      type: z.enum(['IVA', 'IIBB', 'MUNICIPAL', 'OTHER']),
      description: z.string(),
      jurisdiction: z.string(),
      rate: z.string(),
      baseAmount: z.string(),
      amount: z.string(),
    })
  ),
  total: z.string(),
  doubtful: z.array(z.enum(REVIEW_FIELDS)),
});

export type RawInvoice = z.infer<typeof rawInvoiceSchema>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Antes de validar la salida de MiniMax (que no garantiza el esquema): si falta la condición fiscal
 * del receptor, va 'UNKNOWN' en lugar de descartar toda la lectura. El resto se valida igual.
 */
export function fillMissingRawInvoiceFields(output: unknown): unknown {
  if (!isObject(output) || !isObject(output.recipient)) return output;
  if (output.recipient.taxCondition !== undefined) return output;
  return { ...output, recipient: { ...output.recipient, taxCondition: 'UNKNOWN' } };
}
