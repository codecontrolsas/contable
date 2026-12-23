'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@/generated/prisma/client';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import {
  buildFiltersWhere,
  buildDateRangeFiltersWhere,
  parseSearchParams,
  stateToPrismaParams,
} from '@/shared/components/common/DataTable/helpers';
import { CREDIT_NOTE_TYPES, isCreditNote } from '@/modules/commercial/shared/voucher-utils';
import type { CreateReceiptFormData } from '../../shared/validators';
import { createReceiptSchema, FUNDS_MOVING_PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '../../shared/validators';
import { receiptTotal, resolveReceiptItem, type ReceiptInvoiceBalance } from '../../shared/receipt-totals';
import { pendingForeign, planExchangeDocuments, roundMoney } from '@/modules/commercial/shared/exchange-difference';
import {
  authorizeExchangeDifferenceDocuments,
  createExchangeDifferenceDocument,
  receiptTransactionTimeout,
  type PendingExchangeDifferenceAuthorization,
} from '@/modules/commercial/shared/exchange-difference-document';
import { hasActiveArcaCredential } from '@/shared/lib/arca/active-credential.server';
import { computeInvoiceBalance, type InvoiceBalanceInput } from '@/shared/utils/invoice-balance';
import type { PendingInvoice, ReceiptListItem, ReceiptWithDetails } from '../../shared/types';
import {
  assertRoundingAccountReady,
  createJournalEntryForReceipt,
  reverseJournalEntryForDocument,
} from '@/modules/accounting/features/integrations/commercial';
import { computeRoundingAdjustmentCents, ROUNDING_TOLERANCE_MESSAGE, toCents } from '../../shared/rounding';
import {
  getCheckCancellationBlocker,
  getGeneratedDocumentsBlocker,
} from './shared/cancellation';
import {
  recalculateSalesInvoiceStatus,
  resolveInvoiceStatusByPaidAmount,
} from '@/modules/commercial/shared/sales-invoice-status';
import { checkPermission } from '@/shared/lib/permissions';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import type { MovementChoices } from '../../shared/bank-movement-usage/types';
import { claimMovementForDocument } from '../../shared/bank-movement-usage/usage.server';
import { splitReceiptMovements } from '../../shared/bank-movement-usage/rules';
import {
  assertChoicesBelongToDocument,
  reservePaymentMovements,
  rethrowMovementTaken,
} from '../../shared/bank-movement-usage/reserve.server';
import { arcaFailure, type ArcaFailure } from '@/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server';

// Campos para calcular el saldo de una factura (cobros + NC) y su moneda de referencia
const INVOICE_BALANCE_SELECT = {
  total: true,
  currency: true,
  exchangeRate: true,
  foreignTotal: true,
  receiptItems: {
    where: { receipt: { status: { not: 'CANCELLED' as const } } },
    select: { amount: true },
  },
  creditNoteApplicationsReceived: { select: { amount: true, creditNoteId: true } },
  creditDebitNotes: { select: { id: true, voucherType: true, total: true, status: true } },
} satisfies Prisma.SalesInvoiceSelect;

function toReceiptInvoiceBalance(
  invoice: InvoiceBalanceInput & {
    fullNumber: string;
    currency: string;
    exchangeRate: Prisma.Decimal | null;
    foreignTotal: Prisma.Decimal | null;
  },
): ReceiptInvoiceBalance {
  const { total, pendingAmount } = computeInvoiceBalance(invoice);
  return {
    fullNumber: invoice.fullNumber,
    currency: invoice.currency,
    total,
    pendingAmount: roundMoney(pendingAmount),
    exchangeRate: invoice.exchangeRate != null ? Number(invoice.exchangeRate) : null,
    foreignTotal: invoice.foreignTotal != null ? Number(invoice.foreignTotal) : null,
  };
}

/**
 * Obtiene las facturas pendientes de cobro de un cliente
 */
export async function getPendingInvoices(customerId: string): Promise<PendingInvoice[]> {
  await checkPermission('commercial.treasury.receipts', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const invoices = await prisma.salesInvoice.findMany({
      where: {
        companyId,
        customerId,
        status: {
          in: ['CONFIRMED', 'PARTIAL_PAID'],
        },
        // NC se compensa automáticamente, no se cobra
        voucherType: {
          notIn: CREDIT_NOTE_TYPES,
        },
      },
      select: {
        id: true,
        fullNumber: true,
        issueDate: true,
        status: true,
        cae: true,
        pointOfSale: { select: { afipEnabled: true } },
        ...INVOICE_BALANCE_SELECT,
      },
      orderBy: { issueDate: 'asc' },
    });
    // Sin credencial ARCA activa, la ND/NC por diferencia de cambio se genera sin CAE (aviso en el form)
    const arcaReady = invoices.some((invoice) => invoice.pointOfSale.afipEnabled)
      ? await hasActiveArcaCredential(companyId)
      : false;

    return invoices.map((invoice) => {
      const balance = toReceiptInvoiceBalance(invoice);
      return {
        id: invoice.id,
        fullNumber: invoice.fullNumber,
        issueDate: invoice.issueDate,
        total: balance.total,
        paidAmount: roundMoney(balance.total - balance.pendingAmount),
        pendingAmount: balance.pendingAmount,
        status: invoice.status,
        currency: balance.currency,
        exchangeRate: balance.exchangeRate,
        foreignTotal: balance.foreignTotal,
        pendingForeign:
          balance.exchangeRate != null && balance.foreignTotal != null
            ? pendingForeign({
                total: balance.total,
                pendingArs: balance.pendingAmount,
                foreignTotal: balance.foreignTotal,
                exchangeRate: balance.exchangeRate,
              })
            : null,
        hasCae: !!invoice.cae,
        afipEnabled: invoice.pointOfSale.afipEnabled,
        arcaReady,
      };
    });
  } catch (error) {
    logger.error('Error al obtener facturas pendientes', { data: { error, customerId } });
    throw new Error('Error al obtener facturas pendientes');
  }
}

/**
 * Crea un nuevo recibo de cobro (borrador)
 */
export async function createReceipt(rawData: CreateReceiptFormData) {
  await checkPermission('commercial.treasury.receipts', 'create', { redirect: true });
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Obtener el siguiente número de recibo
    const lastReceipt = await prisma.receipt.findFirst({
      where: { companyId },
      orderBy: { number: 'desc' },
      select: { number: true },
    });

    const nextNumber = (lastReceipt?.number ?? 0) + 1;
    const fullNumber = `R-${String(nextNumber).padStart(5, '0')}`;

    const parsed = createReceiptSchema.safeParse(rawData);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Datos del recibo inválidos');
    const data = parsed.data;

    // Facturas en USD: el importe y la diferencia de cambio se recalculan acá, no se toman del navegador
    const invoices = await prisma.salesInvoice.findMany({
      where: { id: { in: data.items.map((item) => item.invoiceId) }, companyId, customerId: data.customerId },
      select: { id: true, fullNumber: true, ...INVOICE_BALANCE_SELECT },
    });
    const items = data.items.map((item) => {
      const invoice = invoices.find((inv) => inv.id === item.invoiceId);
      if (!invoice) throw new Error('Una de las facturas no pertenece al cliente');
      return { invoiceId: item.invoiceId, ...resolveReceiptItem(toReceiptInvoiceBalance(invoice), item) };
    });

    // Lo que paga el cliente: lo imputado + diferencias a favor de la empresa (van a una ND al confirmar)
    const totalAmount = receiptTotal(
      items.map((item) => ({ amount: String(item.amount), exchangeDifference: item.exchangeDifference })),
    );
    // Ajuste por redondeo (total − pagos − retenciones): se calcula acá, nunca se toma del navegador.
    // Sin pagos ni retenciones el recibo queda pendiente de vincular y el ajuste es 0.
    const adjustmentCents =
      data.payments.length === 0 && data.withholdings.length === 0
        ? 0
        : computeRoundingAdjustmentCents({
            itemsCents: toCents(totalAmount),
            paymentsCents: data.payments.reduce((sum, p) => sum + toCents(p.amount), 0),
            withholdingsCents: data.withholdings.reduce((sum, w) => sum + toCents(w.amount), 0),
          });
    if (adjustmentCents === null) throw new Error(ROUNDING_TOLERANCE_MESSAGE);
    const roundingAdjustment = new Prisma.Decimal((adjustmentCents / 100).toFixed(2));

    // Crear recibo con items y pagos en transacción
    const receipt = await prisma.$transaction(async (tx) => {
      // Crear recibo
      const newReceipt = await tx.receipt.create({
        data: {
          companyId,
          customerId: data.customerId,
          number: nextNumber,
          fullNumber,
          date: data.date,
          totalAmount: new Prisma.Decimal(totalAmount),
          roundingAdjustment,
          notes: data.notes || null,
          status: 'DRAFT',
          createdBy: userId,
        },
      });

      // Crear items
      await tx.receiptItem.createMany({
        data: items.map((item) => ({
          receiptId: newReceipt.id,
          invoiceId: item.invoiceId,
          amount: new Prisma.Decimal(item.amount),
          exchangeRate: item.exchangeRate != null ? new Prisma.Decimal(item.exchangeRate) : null,
          foreignAmount: item.foreignAmount != null ? new Prisma.Decimal(item.foreignAmount) : null,
          exchangeDifference: item.exchangeDifference != null ? new Prisma.Decimal(item.exchangeDifference) : null,
        })),
      });

      // Los movimientos bancarios que los pagos toman quedan reservados por este borrador
      await reservePaymentMovements(tx, { companyId, kind: 'RECEIPT', ownPaymentIds: [], payments: data.payments });

      // Crear pagos
      await tx.receiptPayment.createMany({
        data: data.payments.map((payment) => ({
          receiptId: newReceipt.id,
          bankMovementId: payment.bankMovementId || null,
          paymentMethod: payment.paymentMethod,
          amount: new Prisma.Decimal(payment.amount),
          cashRegisterId: payment.cashRegisterId || null,
          bankAccountId: payment.bankAccountId || null,
          checkNumber: payment.checkNumber || null,
          cardLast4: payment.cardLast4 || null,
          reference: payment.reference || null,
          // Metadata del cheque / e-cheq
          checkBankName: payment.checkBankName || null,
          checkIssueDate: payment.checkIssueDate || null,
          checkDueDate: payment.checkDueDate || null,
          checkDrawerName: payment.checkDrawerName || null,
          checkDrawerTaxId: payment.checkDrawerTaxId || null,
        })),
      });

      // Crear retenciones
      if (data.withholdings && data.withholdings.length > 0) {
        await tx.receiptWithholding.createMany({
          data: data.withholdings.map((w) => ({
            receiptId: newReceipt.id,
            taxType: w.taxType,
            rate: new Prisma.Decimal(w.rate),
            amount: new Prisma.Decimal(w.amount),
            certificateNumber: w.certificateNumber || null,
          })),
        });
      }

      return newReceipt;
    });

    logger.info('Recibo de cobro creado', {
      data: {
        receiptId: receipt.id,
        fullNumber: receipt.fullNumber,
        totalAmount: totalAmount,
      },
    });

    revalidatePath('/dashboard/commercial/treasury/receipts');

    return { success: true, id: receipt.id };
  } catch (error) {
    rethrowMovementTaken(error);
    logger.error('Error al crear recibo', { data: { error } });
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Error al crear recibo');
  }
}

/** Resultado de confirmar: el rechazo de ARCA trae el detalle para mostrarlo en su diálogo */
export type ConfirmReceiptResult = ActionResult<null> | { ok: false; error: string; arcaFailure: ArcaFailure };

/**
 * Confirma un recibo de cobro (actualiza facturas y crea movimientos)
 */
export async function confirmReceipt(
  receiptId: string,
  movementChoices: MovementChoices = {}
): Promise<ConfirmReceiptResult> {
  await checkPermission('commercial.treasury.receipts', 'approve', { redirect: true });
  // En producción Next oculta el mensaje de lo que se lanza: el motivo del rechazo vuelve en el resultado.
  let arca: ArcaFailure | null = null;
  const result = await toActionResult(async () => {
    const outcome = await confirmReceiptOrThrow(receiptId, movementChoices);
    if (!outcome.success) arca = outcome.arca ? { error: outcome.error, arca: outcome.arca } : { error: outcome.error };
    return null;
  }, 'Error al confirmar recibo');
  // Falló la autorización de ND/NC por diferencia de cambio en ARCA: no se confirmó nada
  if (arca) return { ok: false, error: (arca as ArcaFailure).error, arcaFailure: arca };
  return result;
}

async function confirmReceiptOrThrow(receiptId: string, movementChoices: MovementChoices) {
  const userId = await getCurrentUserId();
  if (!userId) throw new UserFacingError('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new UserFacingError('No hay empresa activa');

  try {
    // Obtener recibo con todos sus datos
    const receipt = await prisma.receipt.findFirst({
      where: {
        id: receiptId,
        companyId,
        status: 'DRAFT',
      },
      include: {
        items: {
          include: {
            invoice: {
              include: {
                lines: { select: { subtotal: true, vatRate: true } },
                pointOfSale: { select: { number: true, afipEnabled: true } },
              },
            },
          },
        },
        payments: true,
        withholdings: true,
      },
    });

    if (!receipt) {
      throw new UserFacingError('Recibo no encontrado o ya confirmado');
    }

    assertChoicesBelongToDocument(movementChoices, receipt.payments.map((p) => p.id));

    // Diferencia de cambio (facturas en USD): ND si el dólar subió, NC si bajó.
    const exchangePlan = planExchangeDocuments(
      receipt.items.map((item) => ({
        invoiceId: item.invoiceId,
        exchangeDifference: item.exchangeDifference != null ? Number(item.exchangeDifference) : null,
      })),
    );
    // La ND/NC de una factura de PV electrónico se autoriza en ARCA solo si la empresa tiene la
    // credencial activa; si no, se genera como antes: numeración local y sin CAE.
    const plannedInvoices = exchangePlan.map((planned) => receipt.items.find((i) => i.invoiceId === planned.invoiceId)!.invoice);
    const arcaReady = plannedInvoices.some((invoice) => invoice.pointOfSale.afipEnabled)
      ? await hasActiveArcaCredential(companyId)
      : false;
    const electronicNotes = arcaReady ? plannedInvoices.filter((invoice) => invoice.pointOfSale.afipEnabled).length : 0;

    // Confirmar recibo y procesar en transacción. Si genera ND/NC electrónicas, se autorizan en
    // ARCA dentro de la transacción: el timeout crece con la cantidad de notas.
    await prisma.$transaction(async (tx) => {
      // 1. Confirmar recibo
      await tx.receipt.update({
        where: { id: receiptId },
        data: {
          status: 'CONFIRMED',
          confirmedBy: userId,
          confirmedAt: new Date(),
        },
      });

      // 1a. El ajuste por redondeo necesita su cuenta contable: se verifica antes de mover fondos
      // y fuera del try/catch del asiento, que tragaría el error.
      await assertRoundingAccountReady(
        { companyId, kind: 'RECEIPT', adjustment: Number(receipt.roundingAdjustment) },
        tx
      );

      // 1b. Diferencia de cambio: la ND se cobra en este mismo recibo; la NC se imputa a la
      // factura. Va antes del paso 2 para que el estado de la factura ya cuente la NC aplicada.
      const pendingArcaDocuments: PendingExchangeDifferenceAuthorization[] = [];
      for (const planned of exchangePlan) {
        const item = receipt.items.find((i) => i.invoiceId === planned.invoiceId)!;
        const invoice = item.invoice;
        if (invoice.exchangeRate == null || item.exchangeRate == null || item.foreignAmount == null) {
          throw new UserFacingError(`Faltan los datos de tipo de cambio del cobro de la factura ${invoice.fullNumber}`);
        }

        const document = await createExchangeDifferenceDocument(tx, {
          companyId,
          userId,
          receiptId,
          invoice: {
            id: invoice.id,
            voucherType: invoice.voucherType,
            pointOfSaleId: invoice.pointOfSaleId,
            pointOfSaleNumber: invoice.pointOfSale.number,
            authorizeInArca: arcaReady && invoice.pointOfSale.afipEnabled,
            customerId: invoice.customerId,
            fullNumber: invoice.fullNumber,
            currency: invoice.currency,
            exchangeRate: Number(invoice.exchangeRate),
            lines: invoice.lines.map((line) => ({ subtotal: Number(line.subtotal), vatRate: Number(line.vatRate) })),
          },
          item: {
            foreignAmount: Number(item.foreignAmount),
            paymentRate: Number(item.exchangeRate),
            difference: Number(item.exchangeDifference),
          },
        });
        if (!document) continue;
        if (document.pendingArcaAuthorization) {
          pendingArcaDocuments.push({
            companyId,
            receiptId,
            originalInvoiceId: invoice.id,
            documentId: document.id,
            pointOfSaleId: invoice.pointOfSaleId,
            pointOfSaleNumber: invoice.pointOfSale.number,
            voucherType: document.voucherType,
          });
        }

        if (planned.kind === 'ND') {
          await tx.receiptItem.create({
            data: { receiptId, invoiceId: document.id, amount: new Prisma.Decimal(document.total) },
          });
        } else {
          await tx.salesCreditNoteApplication.create({
            data: {
              creditNoteId: document.id,
              invoiceId: invoice.id,
              amount: new Prisma.Decimal(document.total),
              companyId,
            },
          });
        }
        await tx.salesInvoice.update({ where: { id: document.id }, data: { status: 'PAID' } });

        logger.info('Nota por diferencia de cambio generada', {
          data: { receiptId, invoiceId: invoice.id, documentId: document.id, kind: planned.kind, total: document.total },
        });
      }

      // 2. Actualizar estado de facturas
      for (const item of receipt.items) {
        const invoice = item.invoice;

        // Calcular total pagado (recibos + NC aplicadas)
        // Sólo recibos confirmados (este ya lo está): ni borradores ni anulados cuentan como cobro
        const existingPayments = await tx.receiptItem.aggregate({
          where: { invoiceId: item.invoiceId, receipt: { status: 'CONFIRMED' } },
          _sum: { amount: true },
        });

        const cnApplications = await tx.salesCreditNoteApplication.aggregate({
          where: { invoiceId: item.invoiceId },
          _sum: { amount: true },
        });

        const totalPaid = Number(existingPayments._sum.amount || 0) + Number(cnApplications._sum.amount || 0);
        const invoiceTotal = Number(invoice.total);

        // Actualizar estado según si está totalmente pagada (comparación en centavos)
        const newStatus = resolveInvoiceStatusByPaidAmount(invoiceTotal, totalPaid);

        await tx.salesInvoice.update({
          where: { id: item.invoiceId },
          data: { status: newStatus },
        });
      }

      // 3. Crear movimientos de caja/banco según formas de pago
      for (const payment of receipt.payments) {
        // Un pago que mueve fondos debe tener destino. Sin él el recibo se confirmaría sin
        // movimiento de caja/banco y sin asiento contable, desfasando el saldo en silencio.
        if (FUNDS_MOVING_PAYMENT_METHODS.includes(payment.paymentMethod) && !payment.cashRegisterId && !payment.bankAccountId) {
          throw new UserFacingError(
            `El cobro con ${PAYMENT_METHOD_LABELS[payment.paymentMethod]} no tiene caja ni cuenta bancaria asignada. Corregí la forma de pago antes de confirmar.`
          );
        }

        if (payment.cashRegisterId) {
          // Obtener sesión activa de la caja
          const activeSession = await tx.cashRegisterSession.findFirst({
            where: {
              cashRegisterId: payment.cashRegisterId,
              status: 'OPEN',
            },
            select: { id: true },
          });

          if (!activeSession) {
            throw new UserFacingError('No hay sesión abierta para la caja seleccionada');
          }

          // Movimiento de caja
          await tx.cashMovement.create({
            data: {
              companyId,
              cashRegisterId: payment.cashRegisterId,
              sessionId: activeSession.id,
              type: 'INCOME',
              amount: payment.amount,
              date: receipt.date,
              description: `Cobro de ${receipt.fullNumber}`,
              reference: receipt.fullNumber,
              createdBy: userId,
            },
          });

          // Actualizar saldo esperado de la sesión
          await tx.cashRegisterSession.update({
            where: { id: activeSession.id },
            data: {
              expectedBalance: {
                increment: payment.amount,
              },
            },
          });
        } else if (
          payment.bankAccountId &&
          FUNDS_MOVING_PAYMENT_METHODS.includes(payment.paymentMethod) &&
          (payment.bankMovementId ?? movementChoices[payment.id])
        ) {
          // El cobro toma un movimiento que ya está en el banco (resumen o carga manual):
          // no se crea otro ni se toca el saldo, que ya lo refleja.
          await claimMovementForDocument(tx, {
            companyId,
            userId,
            movementId: (payment.bankMovementId ?? movementChoices[payment.id])!,
            paymentId: payment.id,
            document: { kind: 'RECEIPT', id: receiptId, fullNumber: receipt.fullNumber },
            expected: { bankAccountId: payment.bankAccountId, amount: payment.amount },
          });
        } else if (payment.bankAccountId && FUNDS_MOVING_PAYMENT_METHODS.includes(payment.paymentMethod)) {
          // Movimiento bancario. Sólo para medios que acreditan de inmediato: ni el cheque ni el
          // e-cheq suman saldo al cobrarse, van a cartera y recién impactan el banco al depositarse.
          const bankAccount = await tx.bankAccount.findUnique({
            where: { id: payment.bankAccountId },
            select: { balance: true },
          });

          if (!bankAccount) {
            throw new UserFacingError('La cuenta bancaria del cobro no existe. Corregí la forma de pago antes de confirmar.');
          }

          await tx.bankMovement.create({
            data: {
              companyId,
              bankAccountId: payment.bankAccountId,
              type: 'DEPOSIT',
              amount: payment.amount,
              date: receipt.date,
              description: `Cobro de ${receipt.fullNumber}`,
              reference: receipt.fullNumber,
              receiptId,
              reconciled: true,
              reconciledAt: new Date(),
              reconciledBy: userId,
              createdBy: userId,
            },
          });

          // Actualizar saldo
          await tx.bankAccount.update({
            where: { id: payment.bankAccountId },
            data: {
              balance: bankAccount.balance.add(payment.amount),
            },
          });
        }

        // 3b. Si el pago es con cheque o e-cheq, crear registro Check como THIRD_PARTY en PORTFOLIO
        if ((payment.paymentMethod === 'CHECK' || payment.paymentMethod === 'ECHEQ') && payment.checkNumber) {
          const isEcheq = payment.paymentMethod === 'ECHEQ';
          await tx.check.create({
            data: {
              companyId,
              type: 'THIRD_PARTY',
              status: 'PORTFOLIO',
              isElectronic: isEcheq,
              checkNumber: payment.checkNumber,
              bankName: payment.checkBankName || payment.reference || 'Sin especificar',
              amount: payment.amount,
              issueDate: payment.checkIssueDate ?? receipt.date,
              dueDate: payment.checkDueDate ?? receipt.date,
              drawerName: payment.checkDrawerName || 'Cliente',
              drawerTaxId: payment.checkDrawerTaxId || null,
              customerId: receipt.customerId,
              // e-cheq: cuenta bancaria donde ingresó (cuenta de depósito)
              bankAccountId: isEcheq ? payment.bankAccountId : null,
              receiptPaymentId: payment.id,
              createdBy: userId,
            },
          });
        }
      }

      // Crear asiento contable automáticamente
      try {
        const journalEntryId = await createJournalEntryForReceipt(receiptId, companyId, tx);

        if (journalEntryId) {
          // Actualizar recibo con referencia al asiento contable
          await tx.receipt.update({
            where: { id: receiptId },
            data: { journalEntryId },
          });

          logger.info('Asiento contable generado para recibo de cobro', {
            data: { receiptId, journalEntryId },
          });
        }
      } catch (error) {
        // Re-lanzar errores de período bloqueado (el usuario debe saberlo)
        if (error instanceof Error && error.message.includes('período está cerrado')) {
          throw error instanceof UserFacingError ? error : new UserFacingError(error.message);
        }
        logger.warn('No se pudo generar asiento contable para recibo', {
          data: { receiptId, error },
        });
      }

      // 4. Último paso: ND/NC de puntos de venta electrónicos → número y CAE de ARCA. Va al final
      // para que ningún paso posterior pueda revertir un comprobante ya autorizado. Si ARCA
      // rechaza (o una nota no valida), se revierte todo el recibo y el error llega al usuario. Si
      // una nota ya había quedado autorizada, el reintento la recupera (clave recibo + factura + tipo).
      const authorizedDocuments = await authorizeExchangeDifferenceDocuments(tx, pendingArcaDocuments);
      for (const authorized of authorizedDocuments) {
        logger.info('Nota por diferencia de cambio autorizada en ARCA', { data: { receiptId, ...authorized } });
      }
    }, { timeout: receiptTransactionTimeout(electronicNotes), maxWait: 10_000 });

    logger.info('Recibo de cobro confirmado', {
      data: {
        receiptId,
        fullNumber: receipt.fullNumber,
      },
    });

    revalidatePath('/dashboard/commercial/treasury/receipts');

    return { success: true as const };
  } catch (error) {
    rethrowMovementTaken(error);
    logger.error('Error al confirmar recibo', { data: { error, receiptId } });
    // Los errores de ARCA se devuelven (en producción Next oculta el mensaje de los que se tiran)
    const failure = arcaFailure(error);
    if (failure) return { success: false as const, ...failure };
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Error al confirmar recibo');
  }
}

/**
 * Anula un recibo confirmado, deshaciendo todo lo que generó su confirmación:
 * contramovimientos de caja y banco, cheques en cartera anulados, asiento anulado
 * (o eliminado si seguía en borrador) y facturas devueltas a su saldo pendiente.
 * El recibo queda en CANCELLED como rastro; para corregirlo se carga uno nuevo.
 */
export async function cancelReceipt(receiptId: string) {
  await checkPermission('commercial.treasury.receipts', 'approve', { redirect: true });
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const receipt = await prisma.receipt.findFirst({
      where: { id: receiptId, companyId, status: 'CONFIRMED' },
      select: {
        id: true,
        fullNumber: true,
        journalEntryId: true,
        items: { select: { invoiceId: true } },
        generatedDocuments: {
          where: { status: { not: 'CANCELLED' } },
          select: { id: true, fullNumber: true, voucherType: true, cae: true, journalEntryId: true },
        },
        payments: {
          select: {
            id: true,
            amount: true,
            paymentMethod: true,
            bankAccountId: true,
            bankMovementId: true,
            cashRegisterId: true,
            cashRegister: { select: { name: true } },
          },
        },
        bankMovements: {
          select: { id: true, bankAccountId: true, amount: true, type: true },
        },
      },
    });

    if (!receipt) {
      throw new Error('Recibo no encontrado o no está confirmado');
    }

    const checks = await prisma.check.findMany({
      where: { companyId, receiptPaymentId: { in: receipt.payments.map((p) => p.id) } },
      select: { id: true, checkNumber: true, status: true },
    });

    const checkBlocker = getCheckCancellationBlocker(checks);
    if (checkBlocker) throw new Error(checkBlocker);

    const documentsBlocker = getGeneratedDocumentsBlocker(receipt.generatedDocuments);
    if (documentsBlocker) throw new Error(documentsBlocker);

    const now = new Date();
    const cancelDescription = `Anulación de cobro ${receipt.fullNumber}`;

    await prisma.$transaction(async (tx) => {
      // 1. Marcar anulado primero: así los recálculos de facturas ya no lo cuentan
      await tx.receipt.update({
        where: { id: receipt.id },
        data: { status: 'CANCELLED' },
      });

      // 2. Contramovimientos de caja, en la sesión abierta de cada caja
      for (const payment of receipt.payments) {
        if (!payment.cashRegisterId) continue;

        const activeSession = await tx.cashRegisterSession.findFirst({
          where: { cashRegisterId: payment.cashRegisterId, status: 'OPEN' },
          select: { id: true },
        });

        if (!activeSession) {
          throw new Error(
            `Para anular el recibo, abrí una sesión en la caja "${payment.cashRegister?.name ?? 'del cobro'}": el egreso de la anulación se registra en la sesión abierta.`
          );
        }

        await tx.cashMovement.create({
          data: {
            companyId,
            cashRegisterId: payment.cashRegisterId,
            sessionId: activeSession.id,
            type: 'EXPENSE',
            amount: payment.amount,
            date: now,
            description: cancelDescription,
            reference: receipt.fullNumber,
            createdBy: userId,
          },
        });

        await tx.cashRegisterSession.update({
          where: { id: activeSession.id },
          data: { expectedBalance: { decrement: payment.amount } },
        });
      }

      // 3. Movimientos bancarios: los depósitos que generó el recibo se contramueven; los que
      // tomó (de un resumen o vinculados a mano) solo se liberan, sin tocar el saldo
      const { created, reused } = splitReceiptMovements(
        receipt.payments.map((p) => ({ ...p, amount: Number(p.amount) })),
        receipt.bankMovements.map((m) => ({ ...m, amount: Number(m.amount) }))
      );
      for (const movementId of reused) {
        await tx.bankMovement.update({
          where: { id: movementId },
          data: { receiptId: null, pendingDocument: 'RECEIPT' },
        });
      }
      await tx.receiptPayment.updateMany({
        where: { receiptId: receipt.id },
        data: { bankMovementId: null },
      });
      for (const movement of receipt.bankMovements.filter((m) => created.includes(m.id))) {
        await tx.bankMovement.create({
          data: {
            companyId,
            bankAccountId: movement.bankAccountId,
            type: 'WITHDRAWAL',
            amount: movement.amount,
            date: now,
            description: cancelDescription,
            reference: receipt.fullNumber,
            receiptId: receipt.id,
            reconciled: true,
            reconciledAt: now,
            reconciledBy: userId,
            createdBy: userId,
          },
        });

        await tx.bankAccount.update({
          where: { id: movement.bankAccountId },
          data: { balance: { decrement: movement.amount } },
        });
      }

      // 4. Cheques recibidos que siguen en cartera: se anulan
      const portfolioCheckIds = checks.filter((c) => c.status === 'PORTFOLIO').map((c) => c.id);
      if (portfolioCheckIds.length > 0) {
        await tx.check.updateMany({
          where: { id: { in: portfolioCheckIds } },
          data: { status: 'VOIDED' },
        });
      }

      // 5. Asiento contable
      if (receipt.journalEntryId) {
        const result = await reverseJournalEntryForDocument(
          {
            entryId: receipt.journalEntryId,
            companyId,
            userId,
            description: `Anulación de recibo de cobro ${receipt.fullNumber}`,
          },
          tx
        );
        if (result.action === 'deleted') {
          await tx.receipt.update({ where: { id: receipt.id }, data: { journalEntryId: null } });
        }
      }

      // 5b. ND/NC por diferencia de cambio generadas al confirmar (sin CAE): se anulan con el recibo.
      // La NC deja de estar imputada a la factura; la ND ya no cuenta porque su cobro era este recibo.
      for (const document of receipt.generatedDocuments) {
        await tx.salesCreditNoteApplication.deleteMany({ where: { creditNoteId: document.id } });
        if (document.journalEntryId) {
          const result = await reverseJournalEntryForDocument(
            {
              entryId: document.journalEntryId,
              companyId,
              userId,
              description: `Anulación de ${document.fullNumber} (diferencia de cambio del recibo ${receipt.fullNumber})`,
            },
            tx
          );
          if (result.action === 'deleted') {
            await tx.salesInvoice.update({ where: { id: document.id }, data: { journalEntryId: null } });
          }
        }
        await tx.salesInvoice.update({ where: { id: document.id }, data: { status: 'CANCELLED' } });
      }

      // 6. Recalcular estado de las facturas cobradas
      const invoiceIds = [...new Set(receipt.items.map((item) => item.invoiceId))];
      for (const invoiceId of invoiceIds) {
        await recalculateSalesInvoiceStatus(tx, invoiceId);
      }
    });

    logger.info('Recibo de cobro anulado', {
      data: { receiptId, fullNumber: receipt.fullNumber, companyId, userId },
    });

    revalidatePath('/dashboard/commercial/treasury/receipts');
    revalidatePath('/dashboard/commercial/invoices');

    return { success: true };
  } catch (error) {
    logger.error('Error al anular recibo', { data: { error, receiptId } });
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Error al anular recibo');
  }
}

/**
 * Obtiene la lista de recibos
 */
export async function getReceipts(params: { customerId?: string; status?: string } = {}): Promise<ReceiptListItem[]> {
  await checkPermission('commercial.treasury.receipts', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const receipts = await prisma.receipt.findMany({
      where: {
        companyId,
        ...(params.customerId && { customerId: params.customerId }),
        ...(params.status && { status: params.status as any }),
      },
      select: {
        id: true,
        number: true,
        fullNumber: true,
        date: true,
        totalAmount: true,
        status: true,
        createdAt: true,
        customer: {
          select: {
            id: true,
            name: true,
          },
        },
        _count: {
          select: {
            items: true,
            payments: true,
          },
        },
      },
      orderBy: { number: 'desc' },
      take: 100,
    });

    return receipts.map((r) => ({
      ...r,
      totalAmount: Number(r.totalAmount),
    })) as ReceiptListItem[];
  } catch (error) {
    logger.error('Error al obtener recibos', { data: { error } });
    throw new Error('Error al obtener recibos');
  }
}

/**
 * Obtiene recibos con paginación server-side para DataTable
 */
export async function getReceiptsPaginated(searchParams: DataTableSearchParams) {
  await checkPermission('commercial.treasury.receipts', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const parsed = parseSearchParams(searchParams);
    const { skip, take, orderBy } = stateToPrismaParams(parsed);

    const filtersWhere = buildFiltersWhere(parsed.filters, {
      status: 'status',
    }, { exclude: ['date', 'customer', 'fullNumber'] });

    const dateFiltersWhere = buildDateRangeFiltersWhere(parsed.filters, ['date']);

    // Filtro de texto para número
    const fullNumberFilter = parsed.filters['fullNumber']?.[0];
    const fullNumberWhere = fullNumberFilter
      ? { fullNumber: { contains: fullNumberFilter, mode: 'insensitive' as const } }
      : {};

    // Filtro de texto para cliente
    const customerFilter = parsed.filters['customer'];
    const customerWhere = customerFilter?.[0]
      ? {
          customer: {
            name: { contains: customerFilter[0], mode: 'insensitive' as const },
          },
        }
      : {};

    const where = {
      companyId,
      ...filtersWhere,
      ...dateFiltersWhere,
      ...fullNumberWhere,
      ...customerWhere,
    };

    const [receipts, total] = await Promise.all([
      prisma.receipt.findMany({
        where,
        skip,
        take,
        orderBy: orderBy || { number: 'desc' },
        select: {
          id: true,
          number: true,
          fullNumber: true,
          date: true,
          totalAmount: true,
          status: true,
          createdAt: true,
          customer: {
            select: {
              id: true,
              name: true,
            },
          },
          _count: {
            select: {
              items: true,
              payments: true,
            },
          },
        },
      }),
      prisma.receipt.count({ where }),
    ]);

    const data = receipts.map((r) => ({
      ...r,
      totalAmount: Number(r.totalAmount),
    })) as ReceiptListItem[];

    return { data, total };
  } catch (error) {
    logger.error('Error al obtener recibos paginados', { data: { error } });
    throw new Error('Error al obtener recibos');
  }
}

/**
 * Obtiene el detalle de un recibo
 */
export async function getReceipt(id: string): Promise<ReceiptWithDetails> {
  await checkPermission('commercial.treasury.receipts', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const receipt = await prisma.receipt.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        companyId: true,
        number: true,
        fullNumber: true,
        date: true,
        totalAmount: true,
        roundingAdjustment: true,
        notes: true,
        status: true,
        documentUrl: true,
        documentKey: true,
        createdAt: true,
        company: { select: { name: true } },
        customer: {
          select: {
            id: true,
            name: true,
            taxId: true,
          },
        },
        items: {
          select: {
            id: true,
            amount: true,
            foreignAmount: true,
            exchangeRate: true,
            exchangeDifference: true,
            invoice: {
              select: {
                id: true,
                fullNumber: true,
                total: true,
              },
            },
          },
        },
        payments: {
          select: {
            id: true,
            paymentMethod: true,
            amount: true,
            cashRegister: {
              select: {
                code: true,
                name: true,
              },
            },
            bankAccount: {
              select: {
                bankName: true,
                accountNumber: true,
              },
            },
            checkNumber: true,
            cardLast4: true,
            reference: true,
            checkBankName: true,
            checkIssueDate: true,
            checkDueDate: true,
            checkDrawerName: true,
            checkDrawerTaxId: true,
          },
        },
        withholdings: {
          select: {
            id: true,
            taxType: true,
            rate: true,
            amount: true,
            certificateNumber: true,
          },
        },
        generatedDocuments: {
          select: { id: true, fullNumber: true, voucherType: true, total: true, status: true, cae: true },
          orderBy: { createdAt: 'asc' },
        },
        bankMovements: {
          select: {
            id: true,
            type: true,
            amount: true,
            date: true,
            bankAccount: {
              select: {
                bankName: true,
                accountNumber: true,
              },
            },
          },
        },
      },
    });

    if (!receipt) {
      throw new Error('Recibo no encontrado');
    }

    return {
      ...receipt,
      totalAmount: Number(receipt.totalAmount),
      roundingAdjustment: Number(receipt.roundingAdjustment),
      items: receipt.items.map((item) => ({
        ...item,
        amount: Number(item.amount),
        foreignAmount: item.foreignAmount != null ? Number(item.foreignAmount) : null,
        exchangeRate: item.exchangeRate != null ? Number(item.exchangeRate) : null,
        exchangeDifference: item.exchangeDifference != null ? Number(item.exchangeDifference) : null,
        invoice: {
          ...item.invoice,
          total: Number(item.invoice.total),
        },
      })),
      payments: receipt.payments.map((payment) => ({
        ...payment,
        amount: Number(payment.amount),
      })),
      withholdings: receipt.withholdings.map((w) => ({
        ...w,
        rate: Number(w.rate),
        amount: Number(w.amount),
      })),
      generatedDocuments: receipt.generatedDocuments.map((doc) => ({ ...doc, total: Number(doc.total) })),
      bankMovements: receipt.bankMovements?.map((mov) => ({
        ...mov,
        amount: Number(mov.amount),
      })),
    } as ReceiptWithDetails;
  } catch (error) {
    logger.error('Error al obtener recibo', { data: { error, id } });
    throw new Error('Error al obtener recibo');
  }
}

/**
 * Obtiene cajas activas con sesión abierta (para selector de pago)
 */
export async function getAvailableCashRegisters() {
  await checkPermission('commercial.treasury.receipts', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const cashRegisters = await prisma.cashRegister.findMany({
      where: {
        companyId,
        status: 'ACTIVE',
        sessions: {
          some: {
            status: 'OPEN',
          },
        },
      },
      select: {
        id: true,
        code: true,
        name: true,
        sessions: {
          where: { status: 'OPEN' },
          select: {
            id: true,
            expectedBalance: true,
          },
          take: 1,
        },
      },
    });

    return cashRegisters.map((cr) => ({
      id: cr.id,
      code: cr.code,
      name: cr.name,
      sessionId: cr.sessions[0]?.id,
      balance: Number(cr.sessions[0]?.expectedBalance ?? 0),
    }));
  } catch (error) {
    logger.error('Error al obtener cajas disponibles', { data: { error } });
    return [];
  }
}

/**
 * Obtiene cuentas bancarias activas (para selector de pago)
 */
export async function getAvailableBankAccounts() {
  await checkPermission('commercial.treasury.receipts', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const accounts = await prisma.bankAccount.findMany({
      where: {
        companyId,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        bankName: true,
        accountNumber: true,
        balance: true,
      },
      orderBy: { bankName: 'asc' },
    });

    return accounts.map((a) => ({
      ...a,
      balance: Number(a.balance),
    }));
  } catch (error) {
    logger.error('Error al obtener cuentas bancarias', { data: { error } });
    return [];
  }
}

/**
 * Elimina un recibo en estado DRAFT
 */
export async function deleteReceipt(receiptId: string) {
  await checkPermission('commercial.treasury.receipts', 'delete', { redirect: true });
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Verificar que el recibo exista y esté en estado DRAFT
    const receipt = await prisma.receipt.findFirst({
      where: {
        id: receiptId,
        companyId,
        status: 'DRAFT',
      },
    });

    if (!receipt) {
      throw new Error('Recibo no encontrado o no está en estado borrador');
    }

    // Eliminar el recibo (los items y payments se eliminan en cascada)
    await prisma.receipt.delete({
      where: { id: receiptId },
    });

    logger.info('Recibo eliminado', {
      data: {
        receiptId,
        fullNumber: receipt.fullNumber,
      },
    });

    revalidatePath('/dashboard/commercial/treasury/receipts');

    return { success: true };
  } catch (error) {
    logger.error('Error al eliminar recibo', { data: { error, receiptId } });
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Error al eliminar recibo');
  }
}
