import { PRINTED_TOTAL_TOLERANCE, type TotalCheck } from '@/modules/commercial/shared/document-reading/types';
import { formAmounts } from './form-amounts';
import type { PurchaseInvoiceFormInput } from './validators';

/** Compara el total calculado con el impreso; null si el impreso no se conoce. */
export function checkPrintedTotal(values: Partial<PurchaseInvoiceFormInput>): TotalCheck | null {
  const printed = Number(values.printedTotal ?? '');
  if (!Number.isFinite(printed) || printed <= 0) return null;
  const calculated = formAmounts({ ...values, printedTotal: undefined }).total;
  const difference = Math.abs(Math.round((printed - calculated) * 100)) / 100;
  return { calculated, printed, difference, matches: difference <= PRINTED_TOTAL_TOLERANCE };
}

export type { TotalCheck };
