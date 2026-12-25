'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';
import { createQuoteSchema } from '../shared/validators';
import { computeQuoteAmounts } from '../shared/quote-calculations';
import { pendingToInvoice, prorateDiscountAmount } from '@/modules/commercial/shared/quote-invoicing';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@/generated/prisma/client';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import {
  buildFiltersWhere,
  buildDateRangeFiltersWhere,
  buildTextFiltersWhere,
  parseSearchParams,
  stateToPrismaParams,
} from '@/shared/components/common/DataTable/helpers';
import moment from 'moment';
import { deleteStoredFileSafely } from '@/shared/lib/attachments.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { todayKey } from '@/shared/lib/followup/dates';
import { autoStartSequence, stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { advanceOnQuoteSent, assertOpportunityOwner } from '@/modules/commercial/shared/followup/opportunity-link.server';
import { transferLeadFollowupToClient } from '@/modules/commercial/shared/followup/transfer.server';

// ============================================
// AUTO-EXPIRE OVERDUE QUOTES
// ============================================

async function checkExpiredQuotes(companyId: string) {
  try {
    const now = moment().startOf('day').toDate();

    const createdBy = (await getCurrentUserId()) ?? '';

    const count = await prisma.$transaction(async (tx) => {
      const overdue = await tx.quote.findMany({
        where: {
          companyId,
          status: 'SENT', // Solo vence la oferta: un presupuesto aceptado no vence
          expirationDate: { lt: now, not: null },
        },
        select: { id: true, number: true, leadId: true, contractorId: true, opportunityId: true },
      });
      if (overdue.length === 0) return 0;

      // El status en el where evita registrar dos veces si otra llamada ya los venció
      const result = await tx.quote.updateMany({
        where: { id: { in: overdue.map((q) => q.id) }, status: 'SENT' },
        data: { status: 'EXPIRED' },
      });
      if (result.count === 0) return 0;

      for (const q of overdue) {
        await recordCrmEvent(tx, {
          companyId,
          leadId: q.leadId,
          contractorId: q.contractorId,
          quoteId: q.id,
          opportunityId: q.opportunityId,
          event: 'QUOTE_EXPIRED',
          summary: `Presupuesto ${q.number} vencido`,
          createdBy,
        });
        await stopSequenceRuns(tx, { companyId, where: { quoteId: q.id }, reason: 'QUOTE_CLOSED', createdBy });
      }
      return result.count;
    });

    if (count > 0) {
      logger.info('Presupuestos expirados automáticamente', {
        data: { companyId, count },
      });
    }
  } catch (error) {
    logger.error('Error al verificar presupuestos expirados', {
      data: { companyId, error },
    });
  }
}

// ============================================
// QUERIES
// ============================================

// Obtener presupuestos con paginación server-side para DataTable
export async function getQuotesPaginated(searchParams: DataTableSearchParams) {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Auto-expirar presupuestos vencidos
    await checkExpiredQuotes(companyId);

    const parsed = parseSearchParams(searchParams);
    const { skip, take, orderBy: prismaOrderBy } = stateToPrismaParams(parsed);

    const filtersWhere = buildFiltersWhere(
      parsed.filters,
      { status: 'status' },
      { exclude: ['issueDate', 'number', 'contractor_name', 'lead_name'] },
    );

    const dateFiltersWhere = buildDateRangeFiltersWhere(parsed.filters, ['issueDate']);
    const textFiltersWhere = buildTextFiltersWhere(parsed.filters, ['number']);

    // Filtro de texto para cliente (relación anidada)
    const contractorNameFilter = parsed.filters['contractor_name'];
    const contractorWhere = contractorNameFilter?.[0]
      ? { contractor: { name: { contains: contractorNameFilter[0], mode: 'insensitive' as const } } }
      : {};

    // Filtro de texto para lead (relación anidada)
    const leadNameFilter = parsed.filters['lead_name'];
    const leadWhere = leadNameFilter?.[0]
      ? { lead: { name: { contains: leadNameFilter[0], mode: 'insensitive' as const } } }
      : {};

    // Búsqueda general por número o nombre de cliente/lead
    const searchWhere = parsed.search
      ? {
          OR: [
            { number: { contains: parsed.search, mode: 'insensitive' as const } },
            { contractor: { name: { contains: parsed.search, mode: 'insensitive' as const } } },
            { lead: { name: { contains: parsed.search, mode: 'insensitive' as const } } },
          ],
        }
      : {};

    const where: Prisma.QuoteWhereInput = {
      companyId,
      ...filtersWhere,
      ...dateFiltersWhere,
      ...textFiltersWhere,
      ...contractorWhere,
      ...leadWhere,
      ...searchWhere,
    };

    const orderBy =
      prismaOrderBy && Object.keys(prismaOrderBy).length > 0
        ? prismaOrderBy
        : [{ createdAt: 'desc' as const }];

    const [data, total] = await Promise.all([
      prisma.quote.findMany({
        where,
        select: {
          id: true,
          number: true,
          issueDate: true,
          expirationDate: true,
          status: true,
          subtotal: true,
          vatAmount: true,
          total: true,
          currency: true,
          contractor: {
            select: {
              id: true,
              name: true,
            },
          },
          lead: {
            select: {
              id: true,
              name: true,
            },
          },
          createdAt: true,
          updatedAt: true,
        },
        orderBy,
        skip,
        take,
      }),
      prisma.quote.count({ where }),
    ]);

    return {
      data: data.map((quote) => ({
        ...quote,
        subtotal: Number(quote.subtotal),
        vatAmount: Number(quote.vatAmount),
        total: Number(quote.total),
      })),
      total,
    };
  } catch (error) {
    logger.error('Error al obtener presupuestos paginados', { data: { error } });
    throw error;
  }
}

// Obtener conteos globales para filtros facetados
export async function getQuoteFacetCounts() {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const statusCounts = await prisma.quote.groupBy({
    by: ['status'],
    where: { companyId },
    _count: { status: true },
  });

  return {
    status: Object.fromEntries(statusCounts.map((s) => [s.status, s._count.status])),
  };
}

// Obtener presupuesto por ID
export async function getQuoteById(id: string) {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quote = await prisma.quote.findFirst({
      where: {
        id,
        companyId,
      },
      include: {
        contractor: {
          select: {
            id: true,
            name: true,
            taxId: true,
            email: true,
            phone: true,
            address: true,
          },
        },
        lead: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
        lines: {
          include: {
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                unitOfMeasure: true,
              },
            },
          },
        },
        company: {
          select: {
            name: true,
          },
        },
      },
    });

    if (!quote) {
      throw new Error('Presupuesto no encontrado');
    }

    // Auto-expirar si está vencido
    if (
      quote.expirationDate &&
      moment(quote.expirationDate).isBefore(moment(), 'day') &&
      quote.status === 'SENT'
    ) {
      const createdBy = (await getCurrentUserId()) ?? '';
      await prisma.$transaction(async (tx) => {
        const result = await tx.quote.updateMany({
          where: { id, companyId, status: 'SENT' },
          data: { status: 'EXPIRED' },
        });
        if (result.count > 0) {
          await recordCrmEvent(tx, {
            companyId,
            leadId: quote.leadId,
            contractorId: quote.contractorId,
            quoteId: id,
            opportunityId: quote.opportunityId,
            event: 'QUOTE_EXPIRED',
            summary: `Presupuesto ${quote.number} vencido`,
            createdBy,
          });
          await stopSequenceRuns(tx, { companyId, where: { quoteId: id }, reason: 'QUOTE_CLOSED', createdBy });
        }
      });
      quote.status = 'EXPIRED';
    }

    // Convertir Decimals a Numbers para Client Components
    return {
      ...quote,
      subtotal: Number(quote.subtotal),
      vatAmount: Number(quote.vatAmount),
      total: Number(quote.total),
      globalDiscountPercent: quote.globalDiscountPercent
        ? Number(quote.globalDiscountPercent)
        : null,
      globalDiscountAmount: quote.globalDiscountAmount
        ? Number(quote.globalDiscountAmount)
        : null,
      totalBeforeDiscount: Number(quote.totalBeforeDiscount),
      discountTotal: Number(quote.discountTotal),
      lines: quote.lines.map((line) => ({
        ...line,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
        vatRate: Number(line.vatRate),
        vatAmount: Number(line.vatAmount),
        subtotal: Number(line.subtotal),
        total: Number(line.total),
        discountPercent: line.discountPercent ? Number(line.discountPercent) : null,
        discountAmount: line.discountAmount ? Number(line.discountAmount) : null,
        deliveredQty: Number(line.deliveredQty),
        invoicedQty: Number(line.invoicedQty),
      })),
    };
  } catch (error) {
    logger.error('Error al obtener presupuesto', {
      data: { id, companyId, error },
    });
    throw new Error('Error al obtener el presupuesto');
  }
}

// Obtener próximo número de presupuesto
export async function getNextQuoteNumber(): Promise<string> {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const lastQuote = await prisma.quote.findFirst({
      where: { companyId },
      orderBy: { number: 'desc' },
      select: { number: true },
    });

    // Extract the numeric part from "P-0001" format
    let nextNum = 1;
    if (lastQuote) {
      const match = lastQuote.number.match(/(\d+)$/);
      if (match) {
        nextNum = parseInt(match[1], 10) + 1;
      }
    }

    return `P-${nextNum.toString().padStart(4, '0')}`;
  } catch (error) {
    logger.error('Error al obtener próximo número de presupuesto', {
      data: { companyId, error },
    });
    throw new Error('Error al obtener el próximo número');
  }
}

// ============================================
// MUTATIONS
// ============================================

// Crear presupuesto
export async function createQuote(data: unknown) {
  await checkPermission('commercial.quotes', 'create', { redirect: true });
  const authUserId = await getCurrentUserId();
  if (!authUserId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const validatedData = createQuoteSchema.parse(data);

    // Determinar contractorId o leadId según recipientType
    const contractorId =
      validatedData.recipientType === 'customer' && validatedData.customerId
        ? validatedData.customerId
        : null;
    const leadId =
      validatedData.recipientType === 'lead' && validatedData.leadId
        ? validatedData.leadId
        : null;

    // Verificar que el destinatario existe
    if (contractorId) {
      const contractor = await prisma.contractor.findFirst({
        where: { id: contractorId, companyId },
      });
      if (!contractor) throw new Error('Cliente no encontrado');
    }

    if (leadId) {
      const lead = await prisma.lead.findFirst({
        where: { id: leadId, companyId },
      });
      if (!lead) throw new Error('Lead no encontrado');
    }

    // Obtener próximo número
    const nextNumber = await getNextQuoteNumber();

    // Calcular totales (las líneas a consumo no suman)
    const amounts = computeQuoteAmounts({
      lines: validatedData.lines.map((line) => ({
        billingMode: line.billingMode,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        vatRate: line.vatRate,
        discountPercent: line.discountPercent,
        discountAmount: line.discountAmount,
      })),
      globalDiscountPercent: validatedData.globalDiscountPercent,
      globalDiscountAmount: validatedData.globalDiscountAmount,
    });

    const linesData = validatedData.lines.map((line, i) => {
      const lineAmounts = amounts.lines[i];
      return {
        productId: line.productId,
        description: line.description,
        billingMode: line.billingMode,
        quantity: new Prisma.Decimal(line.quantity),
        unitPrice: new Prisma.Decimal(line.unitPrice),
        vatRate: new Prisma.Decimal(line.vatRate),
        vatAmount: new Prisma.Decimal(lineAmounts.vatAmount),
        subtotal: new Prisma.Decimal(lineAmounts.subtotal),
        total: new Prisma.Decimal(lineAmounts.total),
        discountPercent:
          line.discountPercent != null
            ? new Prisma.Decimal(line.discountPercent)
            : null,
        discountAmount:
          line.discountAmount != null
            ? new Prisma.Decimal(line.discountAmount)
            : null,
      };
    });

    const quoteSubtotal = amounts.subtotal;
    const quoteVatAmount = amounts.vatAmount;
    const quoteTotal = amounts.total;
    const totalBeforeDiscount = amounts.totalBeforeDiscount;
    const discountTotal = amounts.discountTotal;

    // Crear presupuesto en transacción
    const opportunityId = validatedData.opportunityId || null;
    const quote = await prisma.$transaction(async (tx) => {
      if (opportunityId) await assertOpportunityOwner(tx, { companyId, opportunityId, leadId, contractorId });
      const newQuote = await tx.quote.create({
        data: {
          companyId,
          contractorId,
          leadId,
          opportunityId,
          number: nextNumber,
          issueDate: validatedData.issueDate,
          expirationDate: validatedData.expirationDate || null,
          currency: validatedData.currency,
          subtotal: new Prisma.Decimal(quoteSubtotal),
          vatAmount: new Prisma.Decimal(quoteVatAmount),
          total: new Prisma.Decimal(quoteTotal),
          globalDiscountPercent:
            validatedData.globalDiscountPercent != null
              ? new Prisma.Decimal(validatedData.globalDiscountPercent)
              : null,
          globalDiscountAmount:
            validatedData.globalDiscountAmount != null
              ? new Prisma.Decimal(validatedData.globalDiscountAmount)
              : null,
          totalBeforeDiscount: new Prisma.Decimal(totalBeforeDiscount),
          discountTotal: new Prisma.Decimal(discountTotal),
          notes: validatedData.notes || null,
          conditions: validatedData.conditions || null,
          status: 'DRAFT',
          createdBy: authUserId,
          lines: {
            create: linesData,
          },
        },
      });

      return newQuote;
    });

    logger.info('Presupuesto creado', {
      data: {
        quoteId: quote.id,
        number: quote.number,
        total: quote.total.toString(),
        companyId,
      },
    });

    revalidatePath('/dashboard/commercial/quotes');

    return { success: true, id: quote.id };
  } catch (error) {
    logger.error('Error al crear presupuesto', {
      data: { companyId, error },
    });
    throw error;
  }
}

// Actualizar presupuesto (solo en estado DRAFT)
export async function updateQuote(id: string, data: unknown) {
  await checkPermission('commercial.quotes', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Verificar que existe y está en DRAFT
    const existing = await prisma.quote.findFirst({
      where: { id, companyId },
      select: { id: true, status: true, opportunityId: true },
    });

    if (!existing) throw new Error('Presupuesto no encontrado');
    if (existing.status !== 'DRAFT') {
      throw new Error('Solo se pueden editar presupuestos en estado Borrador');
    }

    const validatedData = createQuoteSchema.parse(data);

    // Determinar contractorId o leadId según recipientType
    const contractorId =
      validatedData.recipientType === 'customer' && validatedData.customerId
        ? validatedData.customerId
        : null;
    const leadId =
      validatedData.recipientType === 'lead' && validatedData.leadId
        ? validatedData.leadId
        : null;

    // Verificar que el destinatario existe
    if (contractorId) {
      const contractor = await prisma.contractor.findFirst({
        where: { id: contractorId, companyId },
      });
      if (!contractor) throw new Error('Cliente no encontrado');
    }

    if (leadId) {
      const lead = await prisma.lead.findFirst({
        where: { id: leadId, companyId },
      });
      if (!lead) throw new Error('Lead no encontrado');
    }

    // Calcular totales (las líneas a consumo no suman)
    const amounts = computeQuoteAmounts({
      lines: validatedData.lines.map((line) => ({
        billingMode: line.billingMode,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        vatRate: line.vatRate,
        discountPercent: line.discountPercent,
        discountAmount: line.discountAmount,
      })),
      globalDiscountPercent: validatedData.globalDiscountPercent,
      globalDiscountAmount: validatedData.globalDiscountAmount,
    });

    const linesData = validatedData.lines.map((line, i) => {
      const lineAmounts = amounts.lines[i];
      return {
        productId: line.productId,
        description: line.description,
        billingMode: line.billingMode,
        quantity: new Prisma.Decimal(line.quantity),
        unitPrice: new Prisma.Decimal(line.unitPrice),
        vatRate: new Prisma.Decimal(line.vatRate),
        vatAmount: new Prisma.Decimal(lineAmounts.vatAmount),
        subtotal: new Prisma.Decimal(lineAmounts.subtotal),
        total: new Prisma.Decimal(lineAmounts.total),
        discountPercent:
          line.discountPercent != null
            ? new Prisma.Decimal(line.discountPercent)
            : null,
        discountAmount:
          line.discountAmount != null
            ? new Prisma.Decimal(line.discountAmount)
            : null,
      };
    });

    const quoteSubtotal = amounts.subtotal;
    const quoteVatAmount = amounts.vatAmount;
    const quoteTotal = amounts.total;
    const totalBeforeDiscount = amounts.totalBeforeDiscount;
    const discountTotal = amounts.discountTotal;

    // Actualizar en transacción: borrar líneas existentes y recrear
    // undefined = conservar la oportunidad (revalidándola contra el nuevo destinatario); ''/null = desvincular
    const sent = validatedData.opportunityId;
    const opportunityId = sent === undefined ? undefined : sent || null;
    const toCheck = opportunityId === undefined ? existing.opportunityId : opportunityId;
    await prisma.$transaction(async (tx) => {
      if (toCheck) await assertOpportunityOwner(tx, { companyId, opportunityId: toCheck, leadId, contractorId });
      await tx.quoteLine.deleteMany({ where: { quoteId: id } });

      await tx.quote.update({
        where: { id },
        data: {
          contractorId,
          leadId,
          ...(opportunityId !== undefined && { opportunityId }),
          issueDate: validatedData.issueDate,
          expirationDate: validatedData.expirationDate || null,
          currency: validatedData.currency,
          subtotal: new Prisma.Decimal(quoteSubtotal),
          vatAmount: new Prisma.Decimal(quoteVatAmount),
          total: new Prisma.Decimal(quoteTotal),
          globalDiscountPercent:
            validatedData.globalDiscountPercent != null
              ? new Prisma.Decimal(validatedData.globalDiscountPercent)
              : null,
          globalDiscountAmount:
            validatedData.globalDiscountAmount != null
              ? new Prisma.Decimal(validatedData.globalDiscountAmount)
              : null,
          totalBeforeDiscount: new Prisma.Decimal(totalBeforeDiscount),
          discountTotal: new Prisma.Decimal(discountTotal),
          notes: validatedData.notes || null,
          conditions: validatedData.conditions || null,
          lines: {
            create: linesData,
          },
        },
      });
    });

    logger.info('Presupuesto actualizado', {
      data: { quoteId: id, companyId },
    });

    revalidatePath('/dashboard/commercial/quotes');
    revalidatePath(`/dashboard/commercial/quotes/${id}`);

    return { success: true, id };
  } catch (error) {
    logger.error('Error al actualizar presupuesto', {
      data: { id, companyId, error },
    });
    throw error;
  }
}

// Eliminar presupuesto (solo en estado DRAFT)
export async function deleteQuote(id: string) {
  await checkPermission('commercial.quotes', 'delete', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const existing = await prisma.quote.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        status: true,
        number: true,
        attachments: { select: { fileKey: true } },
      },
    });

    if (!existing) throw new Error('Presupuesto no encontrado');
    if (existing.status !== 'DRAFT') {
      throw new Error('Solo se pueden eliminar presupuestos en estado Borrador');
    }

    // Los archivos adjuntos no se borran por cascada: se eliminan del storage primero
    await Promise.all(existing.attachments.map((a) => deleteStoredFileSafely(a.fileKey)));

    // Cascade will handle lines and attachment rows
    await prisma.quote.delete({ where: { id } });

    logger.info('Presupuesto eliminado', {
      data: { quoteId: id, number: existing.number, companyId },
    });

    revalidatePath('/dashboard/commercial/quotes');

    return { success: true };
  } catch (error) {
    logger.error('Error al eliminar presupuesto', {
      data: { id, companyId, error },
    });
    throw error;
  }
}

// Cambiar estado de presupuesto
export async function updateQuoteStatus(id: string, newStatus: string) {
  // Para ACCEPTED usar permiso 'approve', para el resto 'update'
  if (newStatus === 'ACCEPTED') {
    await checkPermission('commercial.quotes', 'approve', { redirect: true });
  } else {
    await checkPermission('commercial.quotes', 'update', { redirect: true });
  }

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quote = await prisma.quote.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        status: true,
        number: true,
        contractorId: true,
        leadId: true,
        opportunityId: true,
        lines: { select: { id: true } },
      },
    });

    if (!quote) throw new Error('Presupuesto no encontrado');

    // Validar transiciones permitidas
    const validTransitions: Record<string, string[]> = {
      DRAFT: ['SENT'],
      SENT: ['ACCEPTED', 'REJECTED'],
    };

    const allowed = validTransitions[quote.status];
    if (!allowed || !allowed.includes(newStatus)) {
      throw new Error(
        `No se puede cambiar de ${quote.status} a ${newStatus}`,
      );
    }

    // Validaciones específicas por transición
    if (newStatus === 'SENT') {
      if (!quote.contractorId && !quote.leadId) {
        throw new Error(
          'Debe asignar un cliente o lead antes de enviar el presupuesto',
        );
      }
      if (quote.lines.length === 0) {
        throw new Error(
          'Debe agregar al menos una línea antes de enviar el presupuesto',
        );
      }
    }

    const eventByStatus = {
      SENT: { event: 'QUOTE_SENT', suffix: 'enviado' },
      ACCEPTED: { event: 'QUOTE_ACCEPTED', suffix: 'aceptado' },
      REJECTED: { event: 'QUOTE_REJECTED', suffix: 'rechazado' },
    } as const;
    const crmEvent = eventByStatus[newStatus as keyof typeof eventByStatus];
    const createdBy = (await getCurrentUserId()) ?? '';

    await prisma.$transaction(async (tx) => {
      // Solo si sigue en el estado leído: dos cambios simultáneos no registran el evento dos veces
      const { count } = await tx.quote.updateMany({
        where: { id, companyId, status: quote.status },
        data: { status: newStatus as Prisma.EnumQuoteStatusFieldUpdateOperationsInput['set'] },
      });
      if (count === 0) throw new Error(`No se puede cambiar de ${quote.status} a ${newStatus}`);
      if (crmEvent) {
        await recordCrmEvent(tx, {
          companyId,
          leadId: quote.leadId,
          contractorId: quote.contractorId,
          quoteId: id,
          opportunityId: quote.opportunityId,
          event: crmEvent.event,
          summary: `Presupuesto ${quote.number} ${crmEvent.suffix}`,
          createdBy,
        });
      }
      if (newStatus === 'SENT' && quote.opportunityId) {
        await advanceOnQuoteSent(tx, { companyId, opportunityId: quote.opportunityId, createdBy });
      }
      if (newStatus === 'SENT') {
        await autoStartSequence(tx, {
          companyId,
          trigger: 'QUOTE_SENT',
          target: {
            quoteId: id,
            leadId: quote.leadId,
            contractorId: quote.contractorId,
            opportunityId: quote.opportunityId,
          },
          createdBy,
          today: todayKey(),
        });
      } else if (newStatus === 'ACCEPTED' || newStatus === 'REJECTED') {
        await stopSequenceRuns(tx, { companyId, where: { quoteId: id }, reason: 'QUOTE_CLOSED', createdBy });
      }
    });

    logger.info('Estado de presupuesto actualizado', {
      data: {
        quoteId: id,
        from: quote.status,
        to: newStatus,
        companyId,
      },
    });

    revalidatePath('/dashboard/commercial/quotes');
    revalidatePath(`/dashboard/commercial/quotes/${id}`);
    revalidatePath('/dashboard/company/commercial/followup');

    return { success: true };
  } catch (error) {
    logger.error('Error al cambiar estado de presupuesto', {
      data: { id, newStatus, companyId, error },
    });
    throw error;
  }
}

// Duplicar presupuesto
export async function duplicateQuote(id: string) {
  await checkPermission('commercial.quotes', 'create', { redirect: true });
  const authUserId = await getCurrentUserId();
  if (!authUserId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const original = await prisma.quote.findFirst({
      where: { id, companyId },
      include: {
        lines: true,
      },
    });

    if (!original) throw new Error('Presupuesto no encontrado');

    // Obtener próximo número
    const nextNumber = await getNextQuoteNumber();

    const newQuote = await prisma.$transaction(async (tx) => {
      const created = await tx.quote.create({
        data: {
          companyId,
          contractorId: original.contractorId,
          leadId: original.leadId,
          opportunityId: original.opportunityId,
          number: nextNumber,
          issueDate: moment().toDate(),
          expirationDate: original.expirationDate
            ? moment()
                .add(
                  moment(original.expirationDate).diff(
                    moment(original.issueDate),
                    'days',
                  ),
                  'days',
                )
                .toDate()
            : null,
          currency: original.currency,
          subtotal: original.subtotal,
          vatAmount: original.vatAmount,
          total: original.total,
          globalDiscountPercent: original.globalDiscountPercent,
          globalDiscountAmount: original.globalDiscountAmount,
          totalBeforeDiscount: original.totalBeforeDiscount,
          discountTotal: original.discountTotal,
          notes: original.notes,
          conditions: original.conditions,
          status: 'DRAFT',
          createdBy: authUserId,
          lines: {
            create: original.lines.map((line) => ({
              productId: line.productId,
              description: line.description,
              billingMode: line.billingMode,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              vatRate: line.vatRate,
              vatAmount: line.vatAmount,
              subtotal: line.subtotal,
              total: line.total,
              discountPercent: line.discountPercent,
              discountAmount: line.discountAmount,
            })),
          },
        },
      });

      return created;
    });

    logger.info('Presupuesto duplicado', {
      data: {
        originalId: id,
        newId: newQuote.id,
        newNumber: newQuote.number,
        companyId,
      },
    });

    revalidatePath('/dashboard/commercial/quotes');

    return { success: true, id: newQuote.id };
  } catch (error) {
    logger.error('Error al duplicar presupuesto', {
      data: { id, companyId, error },
    });
    throw error;
  }
}

// ============================================
// CONVERSION HELPERS (Quote → Invoice / Delivery)
// ============================================

// Obtener líneas de presupuesto para conversión
export async function getQuoteLinesForConversion(quoteId: string) {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, companyId },
      select: {
        id: true,
        status: true,
        lines: {
          select: {
            id: true,
            productId: true,
            description: true,
            quantity: true,
            unitPrice: true,
            vatRate: true,
            discountPercent: true,
            discountAmount: true,
            billingMode: true,
            deliveredQty: true,
            invoicedQty: true,
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                unitOfMeasure: true,
              },
            },
          },
        },
      },
    });

    if (!quote) throw new Error('Presupuesto no encontrado');

    return {
      quoteId: quote.id,
      status: quote.status,
      lines: quote.lines.map((line) => {
        const quantity = Number(line.quantity);
        const deliveredQty = Number(line.deliveredQty);
        const invoicedQty = Number(line.invoicedQty);

        return {
          id: line.id,
          productId: line.productId,
          description: line.description,
          quantity,
          unitPrice: Number(line.unitPrice),
          vatRate: Number(line.vatRate),
          discountPercent: line.discountPercent ? Number(line.discountPercent) : null,
          discountAmount: line.discountAmount ? Number(line.discountAmount) : null,
          billingMode: line.billingMode,
          deliveredQty,
          invoicedQty,
          remainingToDeliver: Math.max(0, quantity - deliveredQty),
          // A consumo no tiene tope: se informa como pendiente infinito
          remainingToInvoice:
            pendingToInvoice({ billingMode: line.billingMode, quantity, invoicedQty }) ?? Number.POSITIVE_INFINITY,
          product: line.product,
        };
      }),
    };
  } catch (error) {
    logger.error('Error al obtener líneas para conversión', {
      data: { quoteId, companyId, error },
    });
    throw error;
  }
}

// Convertir presupuesto a datos de factura
export async function convertQuoteToInvoiceData(
  quoteId: string,
  selectedLines: Array<{ lineId: string; quantity: number }>,
) {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, companyId },
      include: {
        contractor: {
          select: {
            id: true,
            name: true,
            taxId: true,
            email: true,
          },
        },
        lead: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
        lines: {
          select: {
            id: true,
            productId: true,
            description: true,
            quantity: true,
            unitPrice: true,
            vatRate: true,
            discountPercent: true,
            discountAmount: true,
            billingMode: true,
            invoicedQty: true,
            product: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!quote) throw new Error('Presupuesto no encontrado');
    if (quote.status !== 'ACCEPTED') {
      throw new Error('Solo se pueden convertir presupuestos en estado Aceptado');
    }

    // Validar cantidades
    for (const sel of selectedLines) {
      const line = quote.lines.find((l) => l.id === sel.lineId);
      if (!line) throw new Error(`Línea ${sel.lineId} no encontrada`);

      const remaining = pendingToInvoice({
        billingMode: line.billingMode,
        quantity: Number(line.quantity),
        invoicedQty: Number(line.invoicedQty),
      });
      if (remaining != null && Math.round(sel.quantity * 1000) > Math.round(remaining * 1000)) {
        throw new Error(
          `La cantidad para "${line.product.name}" excede el pendiente de facturar (${remaining})`,
        );
      }
    }

    // Línea de factura vinculada a la línea del presupuesto (el descuento en importe se prorratea)
    const toInvoiceLine = (sel: { lineId: string; quantity: number }) => {
      const line = quote.lines.find((l) => l.id === sel.lineId)!;
      const discountAmount =
        line.billingMode === 'FIXED'
          ? prorateDiscountAmount(
              line.discountAmount != null ? Number(line.discountAmount) : null,
              sel.quantity,
              Number(line.quantity),
              Number(line.invoicedQty),
            )
          : null;
      return {
        quoteLineId: line.id,
        productId: line.productId,
        description: line.description,
        quantity: String(sel.quantity),
        unitPrice: String(Number(line.unitPrice)),
        vatRate: String(Number(line.vatRate)),
        discountPercent: line.discountPercent ? String(Number(line.discountPercent)) : '',
        discountAmount: discountAmount != null ? String(discountAmount) : '',
      };
    };

    // Si tiene lead pero no contractor, necesita crear cliente
    if (quote.leadId && !quote.contractorId) {
      return {
        needsCustomerCreation: true as const,
        leadData: quote.lead,
        quoteId: quote.id,
        currency: quote.currency,
        invoiceLines: selectedLines.map((sel) => toInvoiceLine(sel)),
        quoteLineQuantities: selectedLines,
      };
    }

    return {
      needsCustomerCreation: false as const,
      customerId: quote.contractorId,
      quoteId: quote.id,
      currency: quote.currency,
      invoiceLines: selectedLines.map((sel) => toInvoiceLine(sel)),
      quoteLineQuantities: selectedLines,
    };
  } catch (error) {
    logger.error('Error al convertir presupuesto a factura', {
      data: { quoteId, companyId, error },
    });
    throw error;
  }
}

// Convertir presupuesto a datos de remito
export async function convertQuoteToDeliveryData(
  quoteId: string,
  selectedLines: Array<{ lineId: string; quantity: number }>,
) {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, companyId },
      include: {
        contractor: {
          select: { id: true, name: true },
        },
        lead: {
          select: { id: true, name: true, email: true, phone: true },
        },
        lines: {
          select: {
            id: true,
            productId: true,
            description: true,
            quantity: true,
            unitPrice: true,
            deliveredQty: true,
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                unitOfMeasure: true,
              },
            },
          },
        },
      },
    });

    if (!quote) throw new Error('Presupuesto no encontrado');
    if (quote.status !== 'ACCEPTED') {
      throw new Error('Solo se pueden convertir presupuestos en estado Aceptado');
    }

    // Validar cantidades
    for (const sel of selectedLines) {
      const line = quote.lines.find((l) => l.id === sel.lineId);
      if (!line) throw new Error(`Línea ${sel.lineId} no encontrada`);

      const remaining = Number(line.quantity) - Number(line.deliveredQty);
      if (sel.quantity > remaining) {
        throw new Error(
          `La cantidad para "${line.product.name}" excede el pendiente de entregar (${remaining})`,
        );
      }
    }

    return {
      needsCustomerCreation: !!(quote.leadId && !quote.contractorId),
      leadData: quote.lead,
      customerId: quote.contractorId,
      customerName: quote.contractor?.name ?? quote.lead?.name ?? '',
      quoteId: quote.id,
      deliveryLines: selectedLines.map((sel) => {
        const line = quote.lines.find((l) => l.id === sel.lineId)!;
        return {
          productId: line.productId,
          description: line.description,
          quantity: sel.quantity,
          product: line.product,
        };
      }),
      quoteLineQuantities: selectedLines,
    };
  } catch (error) {
    logger.error('Error al convertir presupuesto a remito', {
      data: { quoteId, companyId, error },
    });
    throw error;
  }
}

// Actualizar presupuesto después de crear remito
export async function updateQuoteAfterDelivery(
  quoteId: string,
  lineUpdates: Array<{ lineId: string; deliveredQty: number }>,
) {
  await checkPermission('commercial.quotes', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    await prisma.$transaction(async (tx) => {
      const quote = await tx.quote.findFirst({
        where: { id: quoteId, companyId },
        select: {
          id: true,
          lines: { select: { id: true, deliveredQty: true } },
        },
      });

      if (!quote) throw new Error('Presupuesto no encontrado');

      for (const update of lineUpdates) {
        const line = quote.lines.find((l) => l.id === update.lineId);
        if (!line) continue;

        const newDeliveredQty = Number(line.deliveredQty) + update.deliveredQty;

        await tx.quoteLine.update({
          where: { id: update.lineId },
          data: { deliveredQty: new Prisma.Decimal(newDeliveredQty) },
        });
      }
    });

    revalidatePath('/dashboard/commercial/quotes');
    revalidatePath(`/dashboard/commercial/quotes/${quoteId}`);

    return { success: true };
  } catch (error) {
    logger.error('Error al actualizar presupuesto después de remito', {
      data: { quoteId, companyId, error },
    });
    throw error;
  }
}

// Crear cliente desde lead
export async function createCustomerFromLead(
  leadId: string,
  quoteId: string,
  customerData: {
    name: string;
    taxId: string;
    taxCondition: string;
    email?: string;
    phone?: string;
    address?: string;
  },
) {
  await checkPermission('commercial.clients', 'create', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const createdBy = (await getCurrentUserId()) ?? '';
    const result = await prisma.$transaction(async (tx) => {
      // Verificar que el lead existe
      const lead = await tx.lead.findFirst({
        where: { id: leadId, companyId },
      });
      if (!lead) throw new Error('Lead no encontrado');

      // Crear contractor
      const contractor = await tx.contractor.create({
        data: {
          companyId,
          name: customerData.name,
          taxId: customerData.taxId,
          taxCondition: customerData.taxCondition as 'RESPONSABLE_INSCRIPTO' | 'MONOTRIBUTISTA' | 'EXENTO' | 'CONSUMIDOR_FINAL',
          email: customerData.email || null,
          phone: customerData.phone || null,
          website: lead.website,
          address: customerData.address || null,
        },
      });

      // Pasar al cliente el seguimiento, los presupuestos y los contactos del lead
      await transferLeadFollowupToClient(tx, {
        companyId,
        leadId,
        contractorId: contractor.id,
        createdBy,
      });

      // Actualizar lead
      await tx.lead.update({
        where: { id: leadId },
        data: {
          convertedAt: new Date(),
          convertedToClientId: contractor.id,
          status: 'CONVERTED',
        },
      });

      // Actualizar presupuesto con el nuevo cliente
      await tx.quote.update({
        where: { id: quoteId },
        data: { contractorId: contractor.id },
      });

      return contractor;
    });

    logger.info('Cliente creado desde lead', {
      data: { leadId, contractorId: result.id, quoteId, companyId },
    });

    revalidatePath('/dashboard/commercial/quotes');
    revalidatePath(`/dashboard/commercial/quotes/${quoteId}`);
    revalidatePath(`/dashboard/company/commercial/leads/${leadId}`);
    revalidatePath('/dashboard/company/commercial/followup');

    return { success: true, customerId: result.id };
  } catch (error) {
    logger.error('Error al crear cliente desde lead', {
      data: { leadId, quoteId, companyId, error },
    });
    throw error;
  }
}
