/**
 * Ajuste por redondeo en asientos de órdenes de pago y recibos de cobro.
 *
 * El ajuste (hasta $1) es la diferencia entre el total del documento y lo que
 * efectivamente se pagó o cobró más retenciones. Se lleva a la cuenta
 * "Diferencias por redondeo" para que el asiento cierre en cero.
 */

import { UserFacingError } from '@/shared/utils/action-result';
import type { JournalEntryLineInput, PrismaTransactionClient } from './types';

export const ROUNDING_ACCOUNT_MISSING_MESSAGE =
  'Configurá la cuenta de Diferencias por redondeo en Contabilidad → Configuración para confirmar documentos con ajuste por redondeo';

export type RoundingDocumentKind = 'PAYMENT_ORDER' | 'RECEIPT';

/**
 * Línea del asiento para el ajuste por redondeo, o null si no hay ajuste.
 *
 * Convención: roundingAdjustment = total imputado − (pagos + retenciones);
 * negativo = se pagó/cobró de más.
 * - OP: ajuste < 0 (se pagó de más) → Debe; ajuste > 0 (se pagó de menos) → Haber.
 * - Recibo: ajuste < 0 (se cobró de más) → Haber; ajuste > 0 (se cobró de menos) → Debe.
 */
export function buildRoundingLine(args: {
  kind: RoundingDocumentKind;
  adjustment: number;
  accountId: string;
  documentNumber: string;
}): JournalEntryLineInput | null {
  const { kind, adjustment, accountId, documentNumber } = args;
  if (adjustment === 0) return null;

  const amount = Math.abs(adjustment);
  const isDebit = kind === 'PAYMENT_ORDER' ? adjustment < 0 : adjustment > 0;

  return {
    accountId,
    debit: isDebit ? amount : 0,
    credit: isDebit ? 0 : amount,
    description: `Ajuste por redondeo - ${documentNumber}`,
  };
}

/**
 * Verifica, antes de confirmar, que exista la cuenta de redondeo cuando el
 * documento va a generar asiento. Bloquea exactamente cuando el asiento se va
 * a armar: hay configuración contable y cuenta de Proveedores (OP) / Clientes
 * (recibo), falta la de redondeo y el ajuste es ≠ 0. Sin configuración o sin
 * esa cuenta no bloquea: no se genera asiento, como antes. No depende de que
 * el módulo Contabilidad esté activo porque los armadores de asiento tampoco.
 */
export async function assertRoundingAccountReady(
  args: { companyId: string; kind: RoundingDocumentKind; adjustment: number },
  tx: PrismaTransactionClient
): Promise<void> {
  const { companyId, kind, adjustment } = args;
  if (adjustment === 0) return;

  const settings = await tx.accountingSettings.findUnique({
    where: { companyId },
    select: { payablesAccountId: true, receivablesAccountId: true, roundingDifferencesAccountId: true },
  });

  if (!settings) return;

  const counterpartAccountId = kind === 'PAYMENT_ORDER' ? settings.payablesAccountId : settings.receivablesAccountId;
  if (!counterpartAccountId) return;

  if (!settings.roundingDifferencesAccountId) {
    throw new UserFacingError(ROUNDING_ACCOUNT_MISSING_MESSAGE);
  }
}
