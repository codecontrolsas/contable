import moment from 'moment';
import type { Prisma } from '@/generated/prisma/client';
import type { JournalEntryStatus } from '@/generated/prisma/enums';
import type { prisma } from '@/shared/lib/prisma';
import { reverseJournalEntryForDocument } from '@/modules/accounting/features/integrations/commercial';
import { UserFacingError } from '@/shared/utils/action-result';
import {
  INCOMING_DOCUMENT_TYPES,
  MATCH_WINDOW_DAYS,
  OUTGOING_DOCUMENT_TYPES,
  movementBlocker,
  type MovementUsageFacts,
} from './rules';
import type { MovementCandidate, MovementDirection, MovementDocumentKind } from './types';

type PrismaTransactionClient = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export type MovementUsage = MovementUsageFacts & {
  id: string;
  bankAccountId: string;
  amount: Prisma.Decimal;
  date: Date;
  description: string;
  journalEntry: { id: string; number: number; status: JournalEntryStatus } | null;
};

const CHANGED_MESSAGE =
  'El movimiento bancario cambió mientras se preparaba el documento: recargá la página';

export async function loadMovementUsage(
  tx: PrismaTransactionClient,
  companyId: string,
  movementId: string
): Promise<MovementUsage | null> {
  const m = await tx.bankMovement.findFirst({
    where: { id: movementId, companyId },
    select: {
      id: true,
      bankAccountId: true,
      type: true,
      amount: true,
      date: true,
      description: true,
      paymentOrderId: true,
      receiptId: true,
      internalTransfer: true,
      bankAccount: { select: { currency: true } },
      check: { select: { id: true } },
      journalEntry: { select: { id: true, number: true, status: true } },
      paymentOrderPayment: {
        select: { id: true, paymentOrder: { select: { status: true, fullNumber: true } } },
      },
      receiptPayment: {
        select: { id: true, receipt: { select: { status: true, fullNumber: true } } },
      },
    },
  });
  if (!m) return null;

  let reservedBy: MovementUsageFacts['reservedBy'] = null;
  if (m.paymentOrderPayment?.paymentOrder.status === 'DRAFT') {
    reservedBy = {
      paymentId: m.paymentOrderPayment.id,
      fullNumber: m.paymentOrderPayment.paymentOrder.fullNumber,
    };
  } else if (m.receiptPayment?.receipt.status === 'DRAFT') {
    reservedBy = { paymentId: m.receiptPayment.id, fullNumber: m.receiptPayment.receipt.fullNumber };
  }

  return {
    id: m.id,
    bankAccountId: m.bankAccountId,
    amount: m.amount,
    date: m.date,
    description: m.description,
    type: m.type,
    currency: m.bankAccount.currency,
    paymentOrderId: m.paymentOrderId,
    receiptId: m.receiptId,
    hasCheck: m.check !== null,
    reservedBy,
    internalTransfer: m.internalTransfer,
    journalEntry: m.journalEntry,
  };
}

export async function findMatchingFreeMovements(
  tx: PrismaTransactionClient,
  args: {
    companyId: string;
    bankAccountId: string;
    amount: Prisma.Decimal;
    direction: MovementDirection;
    date: Date;
  }
): Promise<MovementCandidate[]> {
  const { companyId, bankAccountId, amount, direction, date } = args;
  const types = direction === 'OUTGOING' ? [...OUTGOING_DOCUMENT_TYPES] : [...INCOMING_DOCUMENT_TYPES];

  const rows = await tx.bankMovement.findMany({
    where: {
      companyId,
      bankAccountId,
      amount,
      type: { in: types },
      date: {
        gte: moment(date).subtract(MATCH_WINDOW_DAYS, 'days').startOf('day').toDate(),
        lte: moment(date).add(MATCH_WINDOW_DAYS, 'days').endOf('day').toDate(),
      },
      paymentOrderId: null,
      receiptId: null,
      check: null,
      internalTransfer: false,
      bankAccount: { currency: 'ARS' },
    },
    select: {
      id: true,
      date: true,
      description: true,
      amount: true,
      type: true,
      statementId: true,
      bankAccount: { select: { currency: true } },
      journalEntry: { select: { number: true } },
      paymentOrderPayment: {
        select: { id: true, paymentOrder: { select: { status: true, fullNumber: true } } },
      },
      receiptPayment: {
        select: { id: true, receipt: { select: { status: true, fullNumber: true } } },
      },
    },
  });

  const target = moment(date).valueOf();
  return rows
    .filter((m) => {
      const reserved = m.paymentOrderPayment?.paymentOrder.status === 'DRAFT'
        ? { paymentId: m.paymentOrderPayment.id, fullNumber: m.paymentOrderPayment.paymentOrder.fullNumber }
        : m.receiptPayment?.receipt.status === 'DRAFT'
          ? { paymentId: m.receiptPayment.id, fullNumber: m.receiptPayment.receipt.fullNumber }
          : null;
      return (
        movementBlocker(
          {
            currency: m.bankAccount.currency,
            type: m.type,
            paymentOrderId: null,
            receiptId: null,
            hasCheck: false,
            reservedBy: reserved,
            internalTransfer: false,
          },
          direction
        ) === null
      );
    })
    .sort((a, b) => Math.abs(a.date.getTime() - target) - Math.abs(b.date.getTime() - target))
    .map((m) => ({
      id: m.id,
      date: m.date,
      description: m.description,
      amount: Number(m.amount),
      fromStatement: m.statementId !== null,
      ownEntryNumber: m.journalEntry?.number ?? null,
    }));
}

export async function claimMovementForDocument(
  tx: PrismaTransactionClient,
  args: {
    companyId: string;
    userId: string;
    movementId: string;
    paymentId: string;
    document: { kind: MovementDocumentKind; id: string; fullNumber: string };
    expected: { bankAccountId: string; amount: Prisma.Decimal };
  }
): Promise<void> {
  const { companyId, userId, movementId, paymentId, document, expected } = args;
  const direction: MovementDirection = document.kind === 'PAYMENT_ORDER' ? 'OUTGOING' : 'INCOMING';

  const usage = await loadMovementUsage(tx, companyId, movementId);
  if (
    !usage ||
    movementBlocker(usage, direction, [paymentId]) !== null ||
    usage.bankAccountId !== expected.bankAccountId ||
    !usage.amount.equals(expected.amount)
  ) {
    throw new UserFacingError(CHANGED_MESSAGE);
  }

  const entry = usage.journalEntry;
  if (entry && (entry.status === 'POSTED' || entry.status === 'DRAFT')) {
    if (entry.status === 'POSTED') {
      const settings = await tx.accountingSettings.findUnique({
        where: { companyId },
        select: { lockedUntilDate: true },
      });
      if (settings?.lockedUntilDate && moment(usage.date).isSameOrBefore(moment(settings.lockedUntilDate), 'day')) {
        throw new UserFacingError(
          `El asiento N° ${entry.number} del movimiento es de un período cerrado; no se puede revertir`
        );
      }
    }
    await reverseJournalEntryForDocument(
      {
        entryId: entry.id,
        companyId,
        userId,
        description: `Reversión del asiento del movimiento: se registra con ${document.fullNumber}`,
        date: usage.date,
      },
      tx
    );
  }

  const result = await tx.bankMovement.updateMany({
    where: { id: movementId, companyId, paymentOrderId: null, receiptId: null },
    data: {
      ...(document.kind === 'PAYMENT_ORDER'
        ? { paymentOrderId: document.id }
        : { receiptId: document.id }),
      journalEntryId: null,
      pendingDocument: null,
      reconciled: true,
      reconciledAt: new Date(),
      reconciledBy: userId,
    },
  });
  if (result.count !== 1) throw new UserFacingError(CHANGED_MESSAGE);

  if (document.kind === 'PAYMENT_ORDER') {
    await tx.paymentOrderPayment.update({ where: { id: paymentId }, data: { bankMovementId: movementId } });
  } else {
    await tx.receiptPayment.update({ where: { id: paymentId }, data: { bankMovementId: movementId } });
  }
}
