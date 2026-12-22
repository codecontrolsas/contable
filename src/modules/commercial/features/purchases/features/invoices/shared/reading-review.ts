import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';
import { lineKey, makeReviewMarks, type ReviewKeyOf } from '@/modules/commercial/shared/document-reading/review-marks';

/** Campos de la cabecera que se pueden marcar para revisar. */
type PurchaseHeaderKey =
  | 'supplierId'
  | 'voucherType'
  | 'pointOfSale'
  | 'number'
  | 'issueDate'
  | 'dueDate'
  | 'cae'
  | 'perceptions'
  | 'printedTotal';

/** Parte del formulario marcada para revisar. Las líneas van por el id de su fila, no por su posición. */
export type ReviewKey = ReviewKeyOf<PurchaseHeaderKey>;

/** La moneda no tiene campo en el formulario: se avisa con un texto. */
const PURCHASE_REVIEW_TABLE: Record<ReviewField, { keys: PurchaseHeaderKey[]; label: string }> = {
  supplier: { keys: ['supplierId'], label: 'proveedor' },
  customer: { keys: [], label: 'cliente' },
  voucherType: { keys: ['voucherType'], label: 'tipo de comprobante' },
  number: { keys: ['pointOfSale', 'number'], label: 'número' },
  issueDate: { keys: ['issueDate'], label: 'fecha de emisión' },
  dueDate: { keys: ['dueDate'], label: 'vencimiento' },
  cae: { keys: ['cae'], label: 'CAE' },
  currency: { keys: [], label: 'moneda' },
  perceptions: { keys: ['perceptions'], label: 'percepciones' },
  total: { keys: ['printedTotal'], label: 'total impreso' },
};

export { lineKey };

export const { headerMarks, lineMarks, marksAfterConversion, reviewKeyOf, pendingReviewLabels } =
  makeReviewMarks(PURCHASE_REVIEW_TABLE);
