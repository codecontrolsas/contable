import 'server-only';

import { Prisma } from '@/generated/prisma/client';
import type { VoucherType } from '@/generated/prisma/enums';
import { logger } from '@/shared/lib/logger';
import { toFiscalDate } from '@/shared/utils/fiscal-date';
import { createJournalEntryForSalesInvoice } from '@/modules/accounting/features/integrations/commercial';
import {
  approvedAttemptIssueDate,
  authorizeReservedInvoice,
  reserveArcaNumber,
  validateArcaInvoice,
} from '@/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server';
import {
  differenceVoucherType,
  exchangeDifferenceDescription,
  roundMoney,
  splitDifferenceByVat,
} from './exchange-difference';

type TransactionClient = Parameters<Parameters<typeof import('@/shared/lib/prisma').prisma.$transaction>[0]>[0];

const DIFFERENCE_PRODUCT_CODE = 'DIF-CAMBIO';

export interface ExchangeDifferenceDocumentInput {
  companyId: string;
  userId: string;
  receiptId: string;
  invoice: {
    id: string;
    voucherType: VoucherType;
    pointOfSaleId: string;
    pointOfSaleNumber: number;
    /**
     * La ND/NC se autoriza en ARCA (ver authorizeExchangeDifferenceDocument): punto de venta
     * electrónico y empresa con credencial ARCA activa. Si no, se numera localmente sin CAE.
     */
    authorizeInArca: boolean;
    customerId: string;
    fullNumber: string;
    currency: string;
    exchangeRate: number;
    lines: Array<{ subtotal: number; vatRate: number }>;
  };
  item: { foreignAmount: number; paymentRate: number; difference: number };
}

/** Servicio "Diferencia de cambio" de la empresa (se crea la primera vez) */
async function getDifferenceProductId(tx: TransactionClient, companyId: string, userId: string) {
  const product = await tx.product.upsert({
    where: { companyId_code: { companyId, code: DIFFERENCE_PRODUCT_CODE } },
    update: {},
    create: {
      companyId,
      code: DIFFERENCE_PRODUCT_CODE,
      name: 'Diferencia de cambio',
      type: 'SERVICE',
      trackStock: false,
      vatRate: new Prisma.Decimal(21),
      createdBy: userId,
    },
    select: { id: true },
  });
  return product.id;
}

/** Asiento de la ND/NC. Igual que al confirmar una factura: un período cerrado frena todo, otros errores solo se registran */
async function createDocumentJournalEntry(tx: TransactionClient, companyId: string, documentId: string) {
  try {
    const journalEntryId = await createJournalEntryForSalesInvoice(documentId, companyId, tx);
    if (journalEntryId) {
      await tx.salesInvoice.update({ where: { id: documentId }, data: { journalEntryId } });
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('período está cerrado')) throw error;
    logger.warn('No se pudo generar asiento contable para la nota por diferencia de cambio', {
      data: { documentId, error },
    });
  }
}

/**
 * Crea, confirmada, la ND (diferencia > 0) o NC (diferencia < 0) por diferencia de cambio de una
 * factura cobrada en un recibo. Misma letra y punto de venta que la factura.
 * - Sin autorización en ARCA (punto de venta manual, o electrónico sin credencial ARCA activa): se
 *   numera con el último + 1 y se genera el asiento (sin CAE).
 * - Con autorización en ARCA: queda sin número ni asiento (`pendingArcaAuthorization`); quien
 *   llama debe autorizarla con authorizeExchangeDifferenceDocument como último paso de su transacción.
 * Imputar la ND/NC (ítem de recibo o aplicación de NC) queda a cargo de quien llama.
 */
export async function createExchangeDifferenceDocument(tx: TransactionClient, p: ExchangeDifferenceDocumentInput) {
  const voucherType = differenceVoucherType(p.invoice.voucherType, p.item.difference);
  if (!voucherType) return null;

  const letter = voucherType.slice(-1) as 'A' | 'B' | 'C';
  const parts = splitDifferenceByVat({ difference: p.item.difference, lines: p.invoice.lines, letter });
  const subtotal = roundMoney(parts.reduce((sum, part) => sum + part.net, 0));
  const vatAmount = roundMoney(parts.reduce((sum, part) => sum + part.vatAmount, 0));
  const total = roundMoney(parts.reduce((sum, part) => sum + part.total, 0));

  const posLabel = String(p.invoice.pointOfSaleNumber).padStart(4, '0');
  let number: number | null = null;
  let fullNumber = `${posLabel}-BORRADOR`;
  if (!p.invoice.authorizeInArca) {
    const last = await tx.salesInvoice.findFirst({
      where: { companyId: p.companyId, pointOfSaleId: p.invoice.pointOfSaleId, voucherType },
      orderBy: { number: { sort: 'desc', nulls: 'last' } },
      select: { number: true },
    });
    number = (last?.number ?? 0) + 1;
    fullNumber = `${posLabel}-${String(number).padStart(8, '0')}`;
  }

  // Reintento del recibo otro día: si ARCA ya aprobó esta nota, se recrea con la fecha enviada
  // (si no, la recuperación fallaría por la fecha y el CAE quedaría sin vincular)
  const approvedDate = p.invoice.authorizeInArca
    ? await approvedAttemptIssueDate(tx, {
        companyId: p.companyId,
        context: { receiptId: p.receiptId, originalInvoiceId: p.invoice.id, voucherType },
      })
    : null;

  const productId = await getDifferenceProductId(tx, p.companyId, p.userId);
  const description = exchangeDifferenceDescription({
    invoiceNumber: p.invoice.fullNumber,
    currency: p.invoice.currency,
    foreignAmount: p.item.foreignAmount,
    issueRate: p.invoice.exchangeRate,
    paymentRate: p.item.paymentRate,
  });

  const document = await tx.salesInvoice.create({
    data: {
      companyId: p.companyId,
      customerId: p.invoice.customerId,
      pointOfSaleId: p.invoice.pointOfSaleId,
      voucherType,
      number,
      fullNumber,
      issueDate: approvedDate ?? toFiscalDate(),
      subtotal: new Prisma.Decimal(subtotal),
      netTaxed: new Prisma.Decimal(subtotal),
      vatAmount: new Prisma.Decimal(vatAmount),
      total: new Prisma.Decimal(total),
      totalBeforeDiscount: new Prisma.Decimal(letter === 'B' ? total : subtotal),
      status: 'CONFIRMED',
      originalInvoiceId: p.invoice.id,
      generatedByReceiptId: p.receiptId,
      createdBy: p.userId,
      lines: {
        create: parts.map((part) => ({
          productId,
          description,
          quantity: new Prisma.Decimal(1),
          // Letra B: precio con IVA incluido; A y C: neto
          unitPrice: new Prisma.Decimal(letter === 'B' ? part.total : part.net),
          vatRate: new Prisma.Decimal(part.vatRate),
          vatAmount: new Prisma.Decimal(part.vatAmount),
          subtotal: new Prisma.Decimal(part.net),
          total: new Prisma.Decimal(part.total),
        })),
      },
    },
    select: { id: true, fullNumber: true, total: true, voucherType: true },
  });

  const pendingArcaAuthorization = p.invoice.authorizeInArca;
  if (!pendingArcaAuthorization) await createDocumentJournalEntry(tx, p.companyId, document.id);

  return { id: document.id, fullNumber: document.fullNumber, total, voucherType, pendingArcaAuthorization };
}

/** ND/NC pendiente de autorizar en ARCA al final de la transacción del recibo. */
export type PendingExchangeDifferenceAuthorization = {
  companyId: string;
  /** Recibo y factura original: con el tipo, la clave estable de la nota entre reintentos */
  receiptId: string;
  originalInvoiceId: string;
  documentId: string;
  pointOfSaleId: string;
  pointOfSaleNumber: number;
  voucherType: VoucherType;
};

/** Clave estable de la nota entre reintentos del recibo (su id cambia si el recibo se revierte). */
const attemptContextOf = (p: PendingExchangeDifferenceAuthorization) => ({
  receiptId: p.receiptId,
  originalInvoiceId: p.originalInvoiceId,
  voucherType: p.voucherType,
});

const RECEIPT_TX_BASE_TIMEOUT_MS = 60_000;
const RECEIPT_TX_TIMEOUT_PER_NOTE_MS = 30_000;
const RECEIPT_TX_MAX_TIMEOUT_MS = 300_000;

/**
 * Timeout de la transacción de confirmación de un recibo: cada ND/NC electrónica espera a ARCA
 * (último autorizado, FECAESolicitar) dentro de la transacción. 60 s + 30 s por nota, tope 5 min.
 */
export function receiptTransactionTimeout(electronicNotes: number): number {
  return Math.min(RECEIPT_TX_BASE_TIMEOUT_MS + RECEIPT_TX_TIMEOUT_PER_NOTE_MS * electronicNotes, RECEIPT_TX_MAX_TIMEOUT_MS);
}

/**
 * Autoriza en ARCA todas las ND/NC pendientes de un recibo. Primero valida TODAS (receptor,
 * importes, factura original con CAE…) sin llamar a ARCA: si una es inválida no se autoriza
 * ninguna, así un error de validación no deja notas ya autorizadas en ARCA y revertidas acá.
 */
export async function authorizeExchangeDifferenceDocuments(
  tx: TransactionClient,
  pending: PendingExchangeDifferenceAuthorization[],
) {
  for (const p of pending) {
    await validateArcaInvoice(tx, p.documentId, { attemptKey: { companyId: p.companyId, context: attemptContextOf(p) } });
  }
  const results: Array<{ documentId: string; fullNumber: string; cae: string }> = [];
  for (const p of pending) {
    results.push({ documentId: p.documentId, ...(await authorizeExchangeDifferenceDocument(tx, p)) });
  }
  return results;
}

/**
 * Autoriza en ARCA una ND/NC por diferencia de cambio creada en un punto de venta electrónico:
 * reserva el número (advisory lock), genera el asiento con ese número y pide el CAE. Va al final
 * de la transacción del recibo, para que nada que pueda fallar después deje un comprobante
 * autorizado en ARCA que no existe en el sistema. Si ARCA rechaza, tira y el recibo se revierte.
 * El log de arca_requests no se vincula a la nota (todavía no existe fuera de esta transacción):
 * lleva la clave recibo + factura original + tipo. Si la nota 1 se autorizó y la 2 falla, el
 * recibo se revierte; al reintentarlo, la nota 1 se vuelve a crear con otro id y reserveArcaNumber
 * encuentra su intento por esa clave y recupera el CAE en lugar de pedir otro número.
 */
export async function authorizeExchangeDifferenceDocument(
  tx: TransactionClient,
  p: PendingExchangeDifferenceAuthorization,
) {
  const attemptContext = attemptContextOf(p);
  const reserved = await reserveArcaNumber(
    tx,
    {
      id: p.documentId,
      companyId: p.companyId,
      pointOfSaleId: p.pointOfSaleId,
      pointOfSaleNumber: p.pointOfSaleNumber,
      voucherType: p.voucherType,
    },
    { attemptContext },
  );
  await createDocumentJournalEntry(tx, p.companyId, p.documentId);
  const { cae } = await authorizeReservedInvoice(tx, p.documentId, reserved, { linkLogToInvoice: false, attemptContext });
  const { fullNumber } = await tx.salesInvoice.findUniqueOrThrow({
    where: { id: p.documentId },
    select: { fullNumber: true },
  });
  return { fullNumber, cae };
}
