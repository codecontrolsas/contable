import 'server-only';

import moment from 'moment';
import { Prisma } from '@/generated/prisma/client';
import type { VoucherType } from '@/generated/prisma/enums';
import { logger } from '@/shared/lib/logger';
import { createJournalEntryForSalesInvoice } from '@/modules/accounting/features/integrations/commercial';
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

/**
 * Crea, confirmada y con su asiento, la ND (diferencia > 0) o NC (diferencia < 0) por diferencia de
 * cambio de una factura cobrada en un recibo. Misma letra y punto de venta que la factura, sin CAE.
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

  const last = await tx.salesInvoice.findFirst({
    where: { companyId: p.companyId, pointOfSaleId: p.invoice.pointOfSaleId, voucherType },
    orderBy: { number: { sort: 'desc', nulls: 'last' } },
    select: { number: true },
  });
  const number = (last?.number ?? 0) + 1;
  const fullNumber = `${String(p.invoice.pointOfSaleNumber).padStart(4, '0')}-${String(number).padStart(8, '0')}`;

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
      issueDate: moment().startOf('day').toDate(),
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

  try {
    const journalEntryId = await createJournalEntryForSalesInvoice(document.id, p.companyId, tx);
    if (journalEntryId) {
      await tx.salesInvoice.update({ where: { id: document.id }, data: { journalEntryId } });
    }
  } catch (error) {
    // Igual que al confirmar una factura: un período cerrado frena todo, otros errores solo se registran
    if (error instanceof Error && error.message.includes('período está cerrado')) throw error;
    logger.warn('No se pudo generar asiento contable para la nota por diferencia de cambio', {
      data: { documentId: document.id, error },
    });
  }

  return { id: document.id, fullNumber: document.fullNumber, total, voucherType };
}
