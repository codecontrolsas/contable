'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';
import { checkPermission } from '@/shared/lib/permissions';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { FUNDS_MOVING_PAYMENT_METHODS } from '../validators';
import { directionOf } from './rules';
import { findMatchingFreeMovements } from './usage.server';
import type { MovementDocumentKind, PaymentMovementOptions } from './types';

const PAYMENT_SELECT = {
  id: true,
  paymentMethod: true,
  amount: true,
  bankAccountId: true,
  bankMovementId: true,
  bankAccount: { select: { currency: true, bankName: true } },
} as const;

/**
 * Pagos del documento (borrador) que tienen en el banco un movimiento libre que coincide.
 * Se usa al confirmar para ofrecer ese movimiento en lugar de crear uno duplicado.
 */
export async function getConfirmationMovementOptions(
  kind: MovementDocumentKind,
  documentId: string
): Promise<ActionResult<PaymentMovementOptions[]>> {
  await checkPermission(
    kind === 'PAYMENT_ORDER' ? 'commercial.treasury.payment-orders' : 'commercial.treasury.receipts',
    'approve',
    { redirect: true }
  );

  return toActionResult(
    async () => {
      const companyId = await getActiveCompanyId();
      if (!companyId) throw new UserFacingError('No hay una empresa activa');
      const where = { id: documentId, companyId, status: 'DRAFT' as const };
      const select = { date: true, payments: { select: PAYMENT_SELECT } } as const;
      const doc =
        kind === 'PAYMENT_ORDER'
          ? await prisma.paymentOrder.findFirst({ where, select })
          : await prisma.receipt.findFirst({ where, select });
      if (!doc) throw new UserFacingError('El documento no existe o ya fue confirmado');

      const direction = directionOf(kind);
      const options: PaymentMovementOptions[] = [];
      for (const payment of doc.payments) {
        if (
          !payment.bankAccountId ||
          !payment.bankAccount ||
          payment.bankMovementId ||
          payment.bankAccount.currency !== 'ARS' ||
          !FUNDS_MOVING_PAYMENT_METHODS.includes(payment.paymentMethod)
        ) {
          continue;
        }
        const candidates = await findMatchingFreeMovements(prisma, {
          companyId,
          bankAccountId: payment.bankAccountId,
          amount: payment.amount,
          direction,
          date: doc.date,
        });
        if (candidates.length === 0) continue;
        options.push({
          paymentId: payment.id,
          amount: Number(payment.amount),
          bankLabel: payment.bankAccount.bankName,
          candidates,
        });
      }
      return options;
    },
    'No se pudieron buscar los movimientos del banco',
    (error) => logger.error('Error buscando movimientos para confirmar', { data: { error, kind, documentId } })
  );
}
