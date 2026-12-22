import { Prisma } from '@/generated/prisma/client';
import { logger } from '@/shared/lib/logger';
import type { PrismaTransactionClient } from '../../features/bank-movements/lib/journal-entry.server';
import { UserFacingError } from '@/shared/utils/action-result';
import { directionOf, movementBlocker } from './rules';
import type { MovementChoices, MovementDocumentKind } from './types';
import { loadMovementUsage } from './usage.server';

const CHANGED_MESSAGE =
  'El movimiento bancario cambió mientras se preparaba el documento: recargá la página';
const TAKEN_MESSAGE = 'El movimiento ya está tomado por otro documento';

/**
 * Verifica que un movimiento se pueda reservar para un borrador. `ownPaymentIds` son los pagos
 * actuales del propio borrador (edición): su reserva previa no cuenta como ajena.
 */
export async function assertMovementReservable(
  tx: PrismaTransactionClient,
  args: {
    companyId: string;
    movementId: string;
    kind: MovementDocumentKind;
    bankAccountId: string;
    amount: Prisma.Decimal;
    ownPaymentIds: string[];
  }
): Promise<void> {
  const usage = await loadMovementUsage(tx, args.companyId, args.movementId);
  if (!usage) throw new UserFacingError(CHANGED_MESSAGE);

  const blocker = movementBlocker(usage, directionOf(args.kind), args.ownPaymentIds);
  if (blocker) throw new UserFacingError(blocker);

  if (usage.bankAccountId !== args.bankAccountId || !usage.amount.equals(args.amount)) {
    throw new UserFacingError(CHANGED_MESSAGE);
  }
}

/** Reserva los movimientos de todos los pagos de un borrador que apuntan a uno. */
export async function reservePaymentMovements(
  tx: PrismaTransactionClient,
  args: {
    companyId: string;
    kind: MovementDocumentKind;
    ownPaymentIds: string[];
    payments: { bankMovementId?: string | null; bankAccountId?: string | null; amount: string }[];
  }
): Promise<void> {
  for (const payment of args.payments) {
    if (!payment.bankMovementId) continue;
    if (!payment.bankAccountId) throw new UserFacingError(CHANGED_MESSAGE);
    await assertMovementReservable(tx, {
      companyId: args.companyId,
      movementId: payment.bankMovementId,
      kind: args.kind,
      bankAccountId: payment.bankAccountId,
      amount: new Prisma.Decimal(payment.amount),
      ownPaymentIds: args.ownPaymentIds,
    });
  }
}

/** Las elecciones de movimiento solo pueden referirse a pagos del propio documento. */
export function assertChoicesBelongToDocument(choices: MovementChoices, paymentIds: string[]): void {
  const own = new Set(paymentIds);
  for (const paymentId of Object.keys(choices)) {
    if (!own.has(paymentId)) {
      throw new Error('La elección de movimiento no corresponde a un pago del documento');
    }
  }
}

/**
 * Si el error es un P2002 sobre bank_movement_id lo convierte en un mensaje para el usuario.
 * Cualquier otro error (incluido un P2002 de otra clave única) se deja pasar tal cual.
 */
export function rethrowMovementTaken(error: unknown): void {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return;
  const detail = JSON.stringify(error.meta ?? {});
  if (detail.includes('bank_movement_id') || detail.includes('bankMovementId')) {
    logger.error('Movimiento bancario ya tomado por otro documento', { data: { error } });
    throw new UserFacingError(TAKEN_MESSAGE);
  }
}
