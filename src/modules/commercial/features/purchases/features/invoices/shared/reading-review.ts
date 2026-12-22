import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';

/** Parte del formulario marcada para revisar. Las líneas van por el id de su fila, no por su posición. */
export type ReviewKey =
  | 'supplierId'
  | 'voucherType'
  | 'pointOfSale'
  | 'number'
  | 'issueDate'
  | 'dueDate'
  | 'cae'
  | 'perceptions'
  | 'printedTotal'
  | `line:${string}`;

/** La moneda no tiene campo en el formulario: se avisa con un texto. */
const REVIEW_FIELD_KEYS: Record<ReviewField, { keys: ReviewKey[]; label: string }> = {
  supplier: { keys: ['supplierId'], label: 'proveedor' },
  voucherType: { keys: ['voucherType'], label: 'tipo de comprobante' },
  number: { keys: ['pointOfSale', 'number'], label: 'número' },
  issueDate: { keys: ['issueDate'], label: 'fecha de emisión' },
  dueDate: { keys: ['dueDate'], label: 'vencimiento' },
  cae: { keys: ['cae'], label: 'CAE' },
  currency: { keys: [], label: 'moneda' },
  perceptions: { keys: ['perceptions'], label: 'percepciones' },
  total: { keys: ['printedTotal'], label: 'total impreso' },
};

export const lineKey = (rowId: string): ReviewKey => `line:${rowId}`;

const isLineKey = (key: ReviewKey): boolean => key.startsWith('line:');

export function headerMarks(review: ReviewField[]): ReviewKey[] {
  return review.flatMap((field) => REVIEW_FIELD_KEYS[field].keys);
}

/** Marcas de línea a partir de las posiciones leídas y los ids de las filas en ese momento. */
export function lineMarks(lineReview: number[], rowIds: string[]): ReviewKey[] {
  return lineReview.flatMap((index) => (rowIds[index] ? [lineKey(rowIds[index])] : []));
}

/**
 * Marcas tras volver a calcular los importes con un tipo de cambio: las líneas son nuevas, y de la
 * cabecera quedan las que el usuario no tocó más las que recién aparecen.
 */
export function marksAfterConversion(
  current: Iterable<ReviewKey>,
  before: ReviewField[],
  after: ReviewField[]
): ReviewKey[] {
  const added = after.filter((field) => !before.includes(field));
  return [...[...current].filter((key) => !isLineKey(key)), ...headerMarks(added)];
}

/** Marca que corresponde a un campo del formulario (`lines.2.quantity`, `cae`), o null. */
export function reviewKeyOf(fieldName: string, rowIds: string[]): ReviewKey | null {
  const line = /^lines\.(\d+)\./.exec(fieldName);
  if (line) {
    const rowId = rowIds[Number(line[1])];
    return rowId ? lineKey(rowId) : null;
  }
  const root = fieldName.split('.')[0];
  const keys = Object.values(REVIEW_FIELD_KEYS).flatMap((field) => field.keys);
  return keys.find((key) => key === root) ?? null;
}

/**
 * Nombres de lo que falta revisar y se ve, en el orden de la pantalla. Hasta que se carga el tipo de
 * cambio no se muestran percepciones ni totales; los totales, tampoco sin líneas.
 */
export function pendingReviewLabels(
  marks: ReadonlySet<ReviewKey>,
  rowIds: string[],
  needsExchangeRate: boolean
): string[] {
  const { perceptions, total, ...header } = REVIEW_FIELD_KEYS;
  const labels = (fields: { keys: ReviewKey[]; label: string }[]) =>
    fields.filter(({ keys }) => keys.some((key) => marks.has(key))).map(({ label }) => label);
  const amounts = needsExchangeRate
    ? []
    : rowIds.length === 0
      ? [perceptions]
      : [perceptions, total];
  const lines = rowIds.flatMap((id, index) =>
    marks.has(lineKey(id)) ? [`línea ${index + 1}`] : []
  );
  return [...labels(Object.values(header)), ...lines, ...labels(amounts)];
}
