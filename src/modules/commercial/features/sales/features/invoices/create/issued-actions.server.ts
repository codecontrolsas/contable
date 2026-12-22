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
import { createIssuedInvoiceSchema } from '../shared/validators';
import { assertIssuedInvoiceAllowed } from './issued-checks';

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

      const { fullNumber, duplicate } = await assertIssuedInvoiceAllowed(companyId, input);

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

/**
 * Corrige número, punto de venta, tipo, CAE y vencimiento de una factura emitida mientras sigue en
 * borrador (al confirmarla quedan fijos). Vuelve a aplicar los controles de la carga; el total
 * guardado se toma como el impreso, así que una diferencia de hasta $1 se absorbe.
 */
export async function updateIssuedInvoice(
  id: string,
  data: unknown
): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.invoices', 'update', { redirect: true });

  return toActionResult(
    async () => {
      const userId = await getCurrentUserId();
      if (!userId) throw new UserFacingError('No autenticado');
      const companyId = await getActiveCompanyId();
      if (!companyId) throw new UserFacingError('No hay empresa activa');

      const parsed = createIssuedInvoiceSchema.safeParse(data);
      if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);
      const input = parsed.data;

      const invoice = await prisma.salesInvoice.findFirst({
        where: { id, companyId, status: 'DRAFT' },
        select: { id: true, cae: true, total: true },
      });
      if (!invoice) throw new UserFacingError('Factura no encontrada o no está en borrador');
      if (!invoice.cae) {
        throw new UserFacingError('La factura cambió: recargá la página y volvé a editarla');
      }

      const { fullNumber, duplicate } = await assertIssuedInvoiceAllowed(companyId, input, id);
      // Una emitida se corrige, no se le quita el CAE (el punto de venta sin AFIP lo deja opcional al cargarla)
      if (!input.cae || !input.caeExpiryDate) {
        throw new UserFacingError('Una factura emitida tiene que tener CAE y su vencimiento');
      }

      const amounts = computeInvoiceAmounts({
        voucherType: input.voucherType,
        currency: input.currency,
        exchangeRate: input.exchangeRate,
        globalDiscountPercent: input.globalDiscountPercent,
        globalDiscountAmount: input.globalDiscountAmount,
        lines: input.lines,
        // El total guardado es el impreso: no se vuelve a leer del archivo
        printedTotal: Number(invoice.total),
      });
      const { header, lines } = invoiceAmountsRecord(input, amounts);

      try {
        await prisma.$transaction(async (tx) => {
          // El estado se vuelve a chequear acá: si la confirmaron en otra pestaña, no se toca
          const updated = await tx.salesInvoice.updateMany({
            where: { id, companyId, status: 'DRAFT' },
            data: {
              customerId: input.customerId,
              pointOfSaleId: input.pointOfSaleId,
              voucherType: input.voucherType,
              number: input.number,
              fullNumber,
              issueDate: input.issueDate,
              dueDate: input.dueDate,
              ...header,
              notes: input.notes,
              internalNotes: input.internalNotes,
              originalInvoiceId: input.originalInvoiceId || null,
              cae: input.cae,
              caeExpiryDate: input.caeExpiryDate,
              // Un CAE corregido a mano no lo dio ARCA desde el sistema: su ambiente es desconocido
              ...(input.cae !== invoice.cae ? { arcaEnvironment: null } : {}),
            },
          });
          if (updated.count !== 1) {
            throw new UserFacingError('Factura no encontrada o no está en borrador');
          }
          await tx.salesInvoiceLine.deleteMany({ where: { invoiceId: id } });
          await tx.salesInvoiceLine.createMany({
            data: lines.map((line) => ({ ...line, quoteLineId: null, invoiceId: id })),
          });
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw duplicate;
        }
        throw error;
      }

      logger.info('Factura de venta emitida corregida', {
        data: { invoiceId: id, companyId, userId },
      });
      revalidatePath('/dashboard/commercial/invoices');
      revalidatePath(`/dashboard/commercial/invoices/${id}`);
      return { id };
    },
    'No se pudo guardar la factura. Probá de nuevo.',
    (error) =>
      logger.error('Error al corregir factura de venta emitida', {
        data: { error: error instanceof Error ? error.name : typeof error },
      })
  );
}
