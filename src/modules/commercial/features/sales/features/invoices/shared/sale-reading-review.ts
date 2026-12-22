import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';
import {
  lineKey,
  makeReviewMarks,
  type ReviewKeyOf,
} from '@/modules/commercial/shared/document-reading/review-marks';

/** Campos de la cabecera del formulario de venta que se pueden marcar para revisar. */
type SaleHeaderKey =
  | 'customerId'
  | 'voucherType'
  | 'pointOfSaleId'
  | 'number'
  | 'issueDate'
  | 'dueDate'
  | 'cae'
  | 'currency'
  | 'printedTotal';

/** Parte del formulario marcada para revisar. Las líneas van por el id de su fila, no por su posición. */
export type SaleReviewKey = ReviewKeyOf<SaleHeaderKey>;

/** La factura de venta no admite percepciones: se bloquea antes, así que no hay campo que marcar. */
const SALE_REVIEW_TABLE: Record<ReviewField, { keys: SaleHeaderKey[]; label: string }> = {
  supplier: { keys: [], label: 'proveedor' },
  customer: { keys: ['customerId'], label: 'cliente' },
  voucherType: { keys: ['voucherType'], label: 'tipo de comprobante' },
  number: { keys: ['pointOfSaleId', 'number'], label: 'número' },
  issueDate: { keys: ['issueDate'], label: 'fecha de emisión' },
  dueDate: { keys: ['dueDate'], label: 'vencimiento' },
  cae: { keys: ['cae'], label: 'CAE y vencimiento' },
  currency: { keys: ['currency'], label: 'moneda' },
  perceptions: { keys: [], label: 'percepciones' },
  total: { keys: ['printedTotal'], label: 'total impreso' },
};

export { lineKey };

export const { headerMarks, lineMarks, marksAfterConversion, reviewKeyOf, pendingReviewLabels } =
  makeReviewMarks(SALE_REVIEW_TABLE);
