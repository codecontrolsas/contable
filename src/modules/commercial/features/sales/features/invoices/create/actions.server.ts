'use server';

import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkAnyPermission } from '@/shared/lib/permissions';
import { pendingToInvoice } from '@/modules/commercial/shared/quote-invoicing';
import type { PendingQuoteLine } from '../shared/quote-line-to-invoice';

/** Líneas pendientes de facturar de los presupuestos aceptados de un cliente */
export async function getCustomerPendingQuoteLines(customerId: string): Promise<PendingQuoteLine[]> {
  // El panel se usa al crear y al editar un borrador
  const allowed = await checkAnyPermission([
    { module: 'commercial.invoices', action: 'create' },
    { module: 'commercial.invoices', action: 'update' },
  ]);
  if (!allowed) return [];
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quotes = await prisma.quote.findMany({
      where: { companyId, contractorId: customerId, status: 'ACCEPTED' },
      orderBy: { issueDate: 'asc' },
      select: {
        id: true,
        number: true,
        version: true,
        currency: true,
        globalDiscountPercent: true,
        globalDiscountAmount: true,
        lines: {
          orderBy: { id: 'asc' },
          select: {
            id: true,
            productId: true,
            description: true,
            billingMode: true,
            quantity: true,
            invoicedQty: true,
            unitPrice: true,
            vatRate: true,
            discountPercent: true,
            discountAmount: true,
          },
        },
      },
    });

    return quotes.flatMap((quote) => {
      const hasGlobalDiscount =
        Number(quote.globalDiscountPercent ?? 0) > 0 || Number(quote.globalDiscountAmount ?? 0) > 0;
      return quote.lines
        .map((line): PendingQuoteLine => {
          const state = {
            billingMode: line.billingMode,
            quantity: Number(line.quantity),
            invoicedQty: Number(line.invoicedQty),
          };
          return {
            quoteLineId: line.id,
            quoteId: quote.id,
            quoteNumber: quote.number,
            quoteVersion: quote.version,
            currency: quote.currency,
            hasGlobalDiscount,
            productId: line.productId,
            description: line.description,
            ...state,
            pending: pendingToInvoice(state),
            unitPrice: Number(line.unitPrice),
            vatRate: Number(line.vatRate),
            discountPercent: line.discountPercent != null ? Number(line.discountPercent) : null,
            discountAmount: line.discountAmount != null ? Number(line.discountAmount) : null,
          };
        })
        .filter((line) => line.pending === null || line.pending > 0);
    });
  } catch (error) {
    logger.error('Error al obtener pendientes de presupuestos', {
      data: { companyId, customerId, error },
    });
    throw new Error('Error al obtener los pendientes de presupuestos');
  }
}
