import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';

/** Parte del formulario marcada para revisar. Las líneas van por el id de su fila, no por su posición. */
export type ReviewKeyOf<H extends string> = H | `line:${string}`;

export const lineKey = (rowId: string): `line:${string}` => `line:${rowId}`;

/** Arma las marcas de revisión de un formulario a partir de su tabla campo leído → campos del formulario. */
export function makeReviewMarks<H extends string>(table: Record<ReviewField, { keys: H[]; label: string }>) {
  type Key = ReviewKeyOf<H>;

  const isLineKey = (key: Key): boolean => key.startsWith('line:');

  function headerMarks(review: ReviewField[]): Key[] {
    return review.flatMap((field) => table[field].keys);
  }

  /** Marcas de línea a partir de las posiciones leídas y los ids de las filas en ese momento. */
  function lineMarks(lineReview: number[], rowIds: string[]): Key[] {
    return lineReview.flatMap((index) => (rowIds[index] ? [lineKey(rowIds[index])] : []));
  }

  /**
   * Marcas tras volver a calcular los importes con un tipo de cambio: las líneas son nuevas, y de la
   * cabecera quedan las que el usuario no tocó más las que recién aparecen.
   */
  function marksAfterConversion(current: Iterable<Key>, before: ReviewField[], after: ReviewField[]): Key[] {
    const added = after.filter((field) => !before.includes(field));
    return [...[...current].filter((key) => !isLineKey(key)), ...headerMarks(added)];
  }

  /** Marca que corresponde a un campo del formulario (`lines.2.quantity`, `cae`), o null. */
  function reviewKeyOf(fieldName: string, rowIds: string[]): Key | null {
    const line = /^lines\.(\d+)\./.exec(fieldName);
    if (line) {
      const rowId = rowIds[Number(line[1])];
      return rowId ? lineKey(rowId) : null;
    }
    const root = fieldName.split('.')[0];
    const keys = Object.values(table).flatMap((field) => field.keys);
    return keys.find((key) => key === root) ?? null;
  }

  /**
   * Nombres de lo que falta revisar y se ve, en el orden de la pantalla. Hasta que se carga el tipo de
   * cambio no se muestran percepciones ni totales; los totales, tampoco sin líneas.
   */
  function pendingReviewLabels(marks: ReadonlySet<Key>, rowIds: string[], needsExchangeRate: boolean): string[] {
    const { perceptions, total, ...header } = table;
    const labels = (fields: { keys: H[]; label: string }[]) =>
      fields.filter(({ keys }) => keys.some((key) => marks.has(key))).map(({ label }) => label);
    const amounts = needsExchangeRate
      ? []
      : rowIds.length === 0
        ? [perceptions]
        : [perceptions, total];
    const lines = rowIds.flatMap((id, index) => (marks.has(lineKey(id)) ? [`línea ${index + 1}`] : []));
    return [...labels(Object.values(header)), ...lines, ...labels(amounts)];
  }

  return { headerMarks, lineMarks, marksAfterConversion, reviewKeyOf, pendingReviewLabels };
}
