import { TOTAL_TOLERANCE } from './amounts';
import { formAmounts } from './form-amounts';
import type { PurchaseInvoiceFormInput } from './validators';

export interface TotalCheck {
  /** Total de líneas y percepciones, sin el ajuste de centavos hacia el impreso. */
  calculated: number;
  printed: number;
  /** Diferencia en pesos, sin signo. */
  difference: number;
  /** Hasta $1 cuenta como redondeo y se guarda el total impreso. */
  matches: boolean;
}

/** Compara el total calculado con el impreso; null si el impreso no se conoce. */
export function checkPrintedTotal(values: Partial<PurchaseInvoiceFormInput>): TotalCheck | null {
  const printed = Number(values.printedTotal ?? '');
  if (!Number.isFinite(printed) || printed <= 0) return null;
  const calculated = formAmounts({ ...values, printedTotal: undefined }).total;
  const difference = Math.abs(Math.round((printed - calculated) * 100)) / 100;
  return { calculated, printed, difference, matches: difference <= TOTAL_TOLERANCE };
}
