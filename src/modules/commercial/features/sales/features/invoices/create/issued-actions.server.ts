'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@/generated/prisma/client';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { computeInvoiceAmounts } from '../shared/invoice-calculations';
import { invoiceAmountsRecord } from '../shared/invoice-record';
import { createIssuedInvoiceSchema, VOUCHER_TYPE_LABELS } from '../shared/validators';

/**
 * Guarda como borrador una factura de venta ya emitida: conserva el número, el CAE y su
 * vencimiento del archivo en lugar de asignar el próximo número.
 */
export async function createIssuedInvoice(data: unknown): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.invoices', 'create', { redirect: true });

  return toActionResult(
    async () => {
      const userId = await getCurrentUserId();
      if (!userId) throw new UserFacingError('No autenticado');
      const companyId = await getActiveCompanyId();
      if (!companyId) throw new UserFacingError('No hay empresa activa');

      const parsed = createIssuedInvoiceSchema.safeParse(data);
      if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);
      const input = parsed.data;

      if (input.voucherType === 'RECIBO') {
        throw new UserFacingError('Los recibos no se cargan como factura');
      }

      const pointOfSale = await prisma.salesPointOfSale.findFirst({
        where: { id: input.pointOfSaleId, companyId, isActive: true },
        select: { id: true, number: true, afipEnabled: true },
      });
      if (!pointOfSale) throw new UserFacingError('El punto de venta no existe o está inactivo');

      const posLabel = pointOfSale.number.toString().padStart(4, '0');
      if (pointOfSale.afipEnabled && !input.cae) {
        throw new UserFacingError(
          `El punto de venta ${posLabel} emite con AFIP: cargá el CAE y su vencimiento`
        );
      }

      const customer = await prisma.contractor.findFirst({
        where: { id: input.customerId, companyId },
        select: { id: true },
      });
      if (!customer) throw new UserFacingError('El cliente no existe');

      if (input.originalInvoiceId) {
        const original = await prisma.salesInvoice.findFirst({
          where: { id: input.originalInvoiceId, companyId, customerId: input.customerId },
          select: { id: true },
        });
        if (!original) {
          throw new UserFacingError('La factura original no existe o es de otro cliente');
        }
      }

      const fullNumber = `${posLabel}-${input.number.toString().padStart(8, '0')}`;
      const duplicate = new UserFacingError(
        `Ya existe la ${VOUCHER_TYPE_LABELS[input.voucherType]} ${fullNumber}`
      );

      const existing = await prisma.salesInvoice.findFirst({
        where: { pointOfSaleId: input.pointOfSaleId, voucherType: input.voucherType, number: input.number },
        select: { id: true },
      });
      if (existing) throw duplicate;

      const amounts = computeInvoiceAmounts({
        voucherType: input.voucherType,
        currency: input.currency,
        exchangeRate: input.exchangeRate,
        globalDiscountPercent: input.globalDiscountPercent,
        globalDiscountAmount: input.globalDiscountAmount,
        lines: input.lines,
        printedTotal: input.printedTotal,
      });
      const { header, lines } = invoiceAmountsRecord(input, amounts);

      let invoice: { id: string };
      try {
        invoice = await prisma.$transaction((tx) =>
          tx.salesInvoice.create({
            data: {
              companyId,
              customerId: input.customerId,
              pointOfSaleId: input.pointOfSaleId,
              voucherType: input.voucherType,
              number: input.number,
              fullNumber,
              issueDate: input.issueDate,
              dueDate: input.dueDate,
              ...header,
              otherTaxes: new Prisma.Decimal(0),
              notes: input.notes,
              internalNotes: input.internalNotes,
              originalInvoiceId: input.originalInvoiceId || null,
              cae: input.cae,
              caeExpiryDate: input.caeExpiryDate,
              status: 'DRAFT',
              createdBy: userId,
              lines: { create: lines.map((line) => ({ ...line, quoteLineId: null })) },
            },
            select: { id: true },
          })
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw duplicate;
        }
        throw error;
      }

      logger.info('Factura de venta emitida cargada', {
        data: { invoiceId: invoice.id, companyId, userId },
      });
      revalidatePath('/dashboard/commercial/invoices');
      return { id: invoice.id };
    },
    'No se pudo guardar la factura. Probá de nuevo.',
    (error) =>
      logger.error('Error al cargar factura de venta emitida', {
        data: { error: error instanceof Error ? error.name : typeof error },
      })
  );
}
