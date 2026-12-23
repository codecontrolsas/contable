'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { createInvoiceSchema } from '../shared/validators';
import { computeInvoiceAmounts } from '../shared/invoice-calculations';
import { invoiceAmountsRecord } from '../shared/invoice-record';
import { resolveDraftNumbering } from '../shared/draft-numbering';
import {
  arcaFailure,
  authorizeReservedInvoice,
  hasRecoverableArcaAttempt,
  PENDING_ARCA_AUTHORIZATION_ERROR,
  reserveArcaNumber,
  type ArcaFailure,
  type ReservedArcaNumber,
} from '../shared/arca-authorization.server';
import { assertIssueDateInWindow, resolveConcept } from '@/shared/lib/arca/voucher-mapping';
import { generatedDocumentCancelBlocker } from '@/modules/commercial/shared/exchange-difference';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { Prisma } from '@/generated/prisma/client';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import { buildFiltersWhere, buildDateRangeFiltersWhere, buildTextFiltersWhere, parseSearchParams, stateToPrismaParams } from '@/shared/components/common/DataTable/helpers';
import {
  validateVoucherType,
  mapTaxStatusToCustomerTaxCondition,
} from '../shared/afip-validation';
import {
  createJournalEntryForSalesInvoice,
  reverseJournalEntryForDocument,
} from '@/modules/accounting/features/integrations/commercial';
import { isCreditNote, isDebitNote } from '@/modules/commercial/shared/voucher-utils';
import { applySalesCreditNote } from '@/modules/commercial/shared/credit-note-compensation';
import { getInvoiceCancellationBlocker, releaseCreditNoteApplications } from '@/modules/commercial/shared/sales-invoice-status';
import { netMovementReversals, quantitiesToDiscount } from '@/modules/commercial/shared/stock-movements';
import { applyQuoteInvoicing, assertQuoteLinesInvoiceable } from '@/modules/commercial/shared/quote-invoicing.server';

// Obtener todas las facturas de venta
export async function getInvoices() {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const authUserId = await getCurrentUserId();
  if (!authUserId) throw new Error('No autenticado');
  const userId = authUserId;

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const invoices = await prisma.salesInvoice.findMany({
      where: {
        companyId: companyId,
      },
      orderBy: [{ issueDate: 'desc' }, { number: { sort: 'desc', nulls: 'last' } }],
      select: {
        id: true,
        voucherType: true,
        number: true,
        fullNumber: true,
        issueDate: true,
        dueDate: true,
        subtotal: true,
        vatAmount: true,
        total: true,
        status: true,
        customer: {
          select: {
            id: true,
            name: true,
            taxId: true,
          },
        },
        pointOfSale: {
          select: {
            id: true,
            number: true,
            name: true,
            afipEnabled: true,
          },
        },
        cae: true,
        caeExpiryDate: true,
        arcaEnvironment: true,
        documentUrl: true,
        documentKey: true,
        companyId: true,
        company: { select: { name: true } },
        createdAt: true,
        updatedAt: true,
      },
    });

    // Convertir Decimals a Numbers para Client Components
    return invoices.map((invoice) => ({
      ...invoice,
      subtotal: Number(invoice.subtotal),
      vatAmount: Number(invoice.vatAmount),
      total: Number(invoice.total),
    }));
  } catch (error) {
    logger.error('Error al obtener facturas', {
      data: { companyId, error },
    });
    throw new Error('Error al obtener las facturas');
  }
}

// Obtener facturas de venta con paginación server-side para DataTable
export async function getInvoicesPaginated(searchParams: DataTableSearchParams) {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const parsed = parseSearchParams(searchParams);
    const { page, pageSize, search, sortBy, sortOrder } = parsed;
    const { skip, take, orderBy: prismaOrderBy } = stateToPrismaParams(parsed);

    const filtersWhere = buildFiltersWhere(parsed.filters, {
      status: 'status',
      voucherType: 'voucherType',
    }, { exclude: ['issueDate', 'fullNumber', 'customer_name'] });

    const dateFiltersWhere = buildDateRangeFiltersWhere(parsed.filters, ['issueDate']);
    const textFiltersWhere = buildTextFiltersWhere(parsed.filters, ['fullNumber']);

    // Filtro de texto para cliente (relación anidada)
    const customerNameFilter = parsed.filters['customer_name'];
    const customerWhere = customerNameFilter?.[0]
      ? { customer: { name: { contains: customerNameFilter[0], mode: 'insensitive' as const } } }
      : {};

    const where: Prisma.SalesInvoiceWhereInput = {
      companyId,
      ...filtersWhere,
      ...dateFiltersWhere,
      ...textFiltersWhere,
      ...customerWhere,
    };

    const orderBy = prismaOrderBy && Object.keys(prismaOrderBy).length > 0
      ? prismaOrderBy
      : [{ issueDate: 'desc' as const }, { number: { sort: 'desc' as const, nulls: 'last' as const } }];

    const [data, total] = await Promise.all([
      prisma.salesInvoice.findMany({
        where,
        select: {
          id: true,
          voucherType: true,
          number: true,
          fullNumber: true,
          issueDate: true,
          dueDate: true,
          subtotal: true,
          vatAmount: true,
          total: true,
          status: true,
          customer: {
            select: {
              id: true,
              name: true,
              taxId: true,
            },
          },
          pointOfSale: {
            select: {
              id: true,
              number: true,
              name: true,
              afipEnabled: true,
            },
          },
          cae: true,
          caeExpiryDate: true,
          arcaEnvironment: true,
          documentUrl: true,
          documentKey: true,
          companyId: true,
          company: { select: { name: true } },
          createdAt: true,
          updatedAt: true,
        },
        orderBy,
        skip,
        take,
      }),
      prisma.salesInvoice.count({ where }),
    ]);

    return {
      data: data.map((invoice) => ({
        ...invoice,
        subtotal: Number(invoice.subtotal),
        vatAmount: Number(invoice.vatAmount),
        total: Number(invoice.total),
      })),
      total,
    };
  } catch (error) {
    logger.error('Error al obtener facturas paginadas', { data: { error } });
    throw error;
  }
}

// Obtener conteos globales para filtros facetados (server-side)
export async function getInvoiceFacetCounts() {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const [statusCounts, voucherTypeCounts] = await Promise.all([
    prisma.salesInvoice.groupBy({
      by: ['status'],
      where: { companyId },
      _count: { status: true },
    }),
    prisma.salesInvoice.groupBy({
      by: ['voucherType'],
      where: { companyId },
      _count: { voucherType: true },
    }),
  ]);

  return {
    status: Object.fromEntries(statusCounts.map((s) => [s.status, s._count.status])),
    voucherType: Object.fromEntries(voucherTypeCounts.map((v) => [v.voucherType, v._count.voucherType])),
  };
}

// Obtener una factura por ID
export async function getInvoiceById(id: string) {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const authUserId = await getCurrentUserId();
  if (!authUserId) throw new Error('No autenticado');
  const userId = authUserId;

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const invoice = await prisma.salesInvoice.findFirst({
      where: {
        id: id,
        companyId: companyId,
      },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            taxId: true,
            email: true,
            phone: true,
            address: true,
          },
        },
        pointOfSale: {
          select: {
            id: true,
            number: true,
            name: true,
            afipEnabled: true,
          },
        },
        generatedByReceipt: { select: { id: true, fullNumber: true } },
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
        journalEntry: {
          select: {
            id: true,
            number: true,
            status: true,
          },
        },
        company: {
          select: {
            name: true,
          },
        },
        // Documentos vinculados
        creditDebitNotes: {
          select: {
            id: true,
            fullNumber: true,
            voucherType: true,
            total: true,
            status: true,
            issueDate: true,
          },
          orderBy: { issueDate: 'desc' },
        },
        originalInvoice: {
          select: {
            id: true,
            fullNumber: true,
            voucherType: true,
          },
        },
        receiptItems: {
          where: { receipt: { status: { not: 'CANCELLED' } } },
          select: {
            amount: true,
            receipt: {
              select: {
                id: true,
                fullNumber: true,
                date: true,
                status: true,
                totalAmount: true,
              },
            },
          },
        },
        creditNoteApplicationsReceived: {
          select: {
            amount: true,
            appliedAt: true,
            creditNote: {
              select: {
                id: true,
                fullNumber: true,
                voucherType: true,
                total: true,
              },
            },
          },
        },
        creditNoteApplicationsGiven: {
          select: {
            amount: true,
            appliedAt: true,
            invoice: {
              select: {
                id: true,
                fullNumber: true,
                voucherType: true,
                total: true,
              },
            },
          },
        },
      },
    });

    if (!invoice) {
      throw new Error('Factura no encontrada');
    }

    // Convertir Decimals a Numbers para Client Components
    return {
      ...invoice,
      subtotal: Number(invoice.subtotal),
      vatAmount: Number(invoice.vatAmount),
      otherTaxes: Number(invoice.otherTaxes),
      total: Number(invoice.total),
      globalDiscountPercent: invoice.globalDiscountPercent ? Number(invoice.globalDiscountPercent) : null,
      globalDiscountAmount: invoice.globalDiscountAmount ? Number(invoice.globalDiscountAmount) : null,
      totalBeforeDiscount: Number(invoice.totalBeforeDiscount),
      discountTotal: Number(invoice.discountTotal),
      exchangeRate: invoice.exchangeRate != null ? Number(invoice.exchangeRate) : null,
      foreignTotal: invoice.foreignTotal != null ? Number(invoice.foreignTotal) : null,
      lines: invoice.lines.map((line) => ({
        ...line,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
        vatRate: Number(line.vatRate),
        vatAmount: Number(line.vatAmount),
        subtotal: Number(line.subtotal),
        total: Number(line.total),
        discountPercent: line.discountPercent ? Number(line.discountPercent) : null,
        discountAmount: line.discountAmount ? Number(line.discountAmount) : null,
      })),
      creditDebitNotes: invoice.creditDebitNotes.map((cn) => ({
        ...cn,
        total: Number(cn.total),
      })),
      receiptItems: invoice.receiptItems.map((item) => ({
        amount: Number(item.amount),
        receipt: {
          ...item.receipt,
          totalAmount: Number(item.receipt.totalAmount),
        },
      })),
      creditNoteApplicationsReceived: invoice.creditNoteApplicationsReceived.map((app) => ({
        amount: Number(app.amount),
        appliedAt: app.appliedAt,
        creditNote: {
          ...app.creditNote,
          total: Number(app.creditNote.total),
        },
      })),
      creditNoteApplicationsGiven: invoice.creditNoteApplicationsGiven.map((app) => ({
        amount: Number(app.amount),
        appliedAt: app.appliedAt,
        invoice: {
          ...app.invoice,
          total: Number(app.invoice.total),
        },
      })),
    };
  } catch (error) {
    logger.error('Error al obtener factura', {
      data: { id, companyId, error },
    });
    throw new Error('Error al obtener la factura');
  }
}

// Obtener próximo número de factura
export async function getNextInvoiceNumber(
  pointOfSaleId: string,
  voucherType: string
): Promise<number> {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const authUserId = await getCurrentUserId();
  if (!authUserId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Obtener el último número usado para este punto de venta y tipo de comprobante
    const lastInvoice = await prisma.salesInvoice.findFirst({
      where: {
        companyId: companyId,
        pointOfSaleId: pointOfSaleId,
        voucherType: voucherType as any,
      },
      orderBy: {
        number: { sort: 'desc', nulls: 'last' },
      },
      select: {
        number: true,
      },
    });

    return (lastInvoice?.number ?? 0) + 1;
  } catch (error) {
    logger.error('Error al obtener próximo número de factura', {
      data: { pointOfSaleId, voucherType, companyId, error },
    });
    throw new Error('Error al obtener el próximo número');
  }
}

// Obtener facturas de un cliente para select de factura original (NC/ND)
export async function getCustomerInvoicesForSelect(customerId: string) {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const invoices = await prisma.salesInvoice.findMany({
    where: {
      companyId,
      customerId,
      status: { in: ['CONFIRMED', 'PAID', 'PARTIAL_PAID'] },
      voucherType: {
        notIn: [
          'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C',
          'NOTA_DEBITO_A', 'NOTA_DEBITO_B', 'NOTA_DEBITO_C',
        ],
      },
    },
    select: {
      id: true,
      fullNumber: true,
      issueDate: true,
      total: true,
      voucherType: true,
    },
    orderBy: { issueDate: 'desc' },
    take: 50,
  });

  return invoices.map((inv) => ({
    id: inv.id,
    fullNumber: inv.fullNumber,
    issueDate: inv.issueDate,
    total: Number(inv.total),
    voucherType: inv.voucherType,
  }));
}

// Crear una nueva factura
export async function createInvoice(data: unknown): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.invoices', 'create', { redirect: true });

  let logCompanyId: string | null = null;
  return toActionResult(
    async () => {
    const userId = await getCurrentUserId();
    if (!userId) throw new UserFacingError('No autenticado');
    const companyId = await getActiveCompanyId();
    if (!companyId) throw new UserFacingError('No hay empresa activa');
    logCompanyId = companyId;

    // Validar datos
    const parsed = createInvoiceSchema.safeParse(data);
    if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);
    const validatedData = parsed.data;

    // Líneas traídas de presupuestos: mismo cliente, presupuesto aceptado y dentro de lo pendiente
    await assertQuoteLinesInvoiceable(
      prisma,
      { companyId, customerId: validatedData.customerId, currency: validatedData.currency },
      validatedData.lines,
    );

    // Verificar que el punto de venta existe y pertenece a la empresa
    const pointOfSale = await prisma.salesPointOfSale.findFirst({
      where: {
        id: validatedData.pointOfSaleId,
        companyId: companyId,
        isActive: true,
      },
    });

    if (!pointOfSale) {
      throw new UserFacingError('Punto de venta no encontrado o inactivo');
    }

    // Verificar que el cliente existe
    const customer = await prisma.contractor.findFirst({
      where: {
        id: validatedData.customerId,
        companyId: companyId,
      },
      select: {
        id: true,
        name: true,
        taxCondition: true,
      },
    });

    if (!customer) {
      throw new UserFacingError('Cliente no encontrado');
    }

    // Obtener condición fiscal de la empresa (emisor)
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { taxStatus: true },
    });

    if (!company) {
      throw new UserFacingError('Empresa no encontrada');
    }

    // Validar tipo de comprobante según AFIP
    const emisorTaxCondition = mapTaxStatusToCustomerTaxCondition(company.taxStatus);
    const receptorTaxCondition = customer.taxCondition;

    const afipValidation = validateVoucherType(
      emisorTaxCondition,
      receptorTaxCondition,
      validatedData.voucherType as any
    );

    if (!afipValidation.isValid) {
      throw new UserFacingError(afipValidation.error);
    }

    // Numeración: en puntos de venta electrónicos el número lo asigna ARCA al confirmar
    const lastInvoice = pointOfSale.afipEnabled
      ? null
      : await prisma.salesInvoice.findFirst({
          where: {
            companyId,
            pointOfSaleId: validatedData.pointOfSaleId,
            voucherType: validatedData.voucherType as Prisma.SalesInvoiceWhereInput['voucherType'],
          },
          orderBy: { number: { sort: 'desc', nulls: 'last' } },
          select: { number: true },
        });
    const { number: draftNumber, fullNumber } = resolveDraftNumbering(
      pointOfSale,
      lastInvoice?.number ?? null
    );

    // Calcular totales (Factura B: precios con IVA incluido; USD: se convierten a pesos al TC de emisión)
    const amounts = computeInvoiceAmounts({
      voucherType: validatedData.voucherType,
      currency: validatedData.currency,
      exchangeRate: validatedData.exchangeRate,
      globalDiscountPercent: validatedData.globalDiscountPercent,
      globalDiscountAmount: validatedData.globalDiscountAmount,
      lines: validatedData.lines,
    });

    const { header, lines: linesData } = invoiceAmountsRecord(validatedData, amounts);

    // Crear factura en transacción
    const invoice = await prisma.$transaction(async (tx) => {
      // Crear factura
      const newInvoice = await tx.salesInvoice.create({
        data: {
          companyId: companyId,
          customerId: validatedData.customerId,
          pointOfSaleId: validatedData.pointOfSaleId,
          voucherType: validatedData.voucherType as any,
          number: draftNumber,
          fullNumber,
          issueDate: validatedData.issueDate,
          dueDate: validatedData.dueDate,
          ...header,
          otherTaxes: new Prisma.Decimal(0),
          notes: validatedData.notes,
          internalNotes: validatedData.internalNotes,
          originalInvoiceId: validatedData.originalInvoiceId || null,
          status: 'DRAFT',
          createdBy: userId,
          lines: {
            create: linesData,
          },
        },
        include: {
          lines: true,
          customer: true,
          pointOfSale: true,
        },
      });

      return newInvoice;
    });

    logger.info('Factura creada', {
      data: {
        invoiceId: invoice.id,
        fullNumber: invoice.fullNumber,
        total: invoice.total.toString(),
        companyId,
        userId,
      },
    });

    revalidatePath('/dashboard/commercial/invoices');
    return { id: invoice.id };
    },
    'Error al crear la factura',
    (error) => logger.error('Error al crear factura', { data: { companyId: logCompanyId, error } }),
  );
}

// Confirmar factura (cambia estado de DRAFT a CONFIRMED y descuenta stock).
// En un punto de venta electrónico reserva el número de ARCA y obtiene el CAE dentro de la
// misma transacción; si ARCA no autoriza, todo se revierte y la factura sigue en borrador.
export async function confirmInvoice(
  id: string,
): Promise<{ success: true; id: string; fullNumber: string; cae: string | null } | ({ success: false } & ArcaFailure)> {
  await checkPermission('commercial.invoices', 'approve', { redirect: true });
  let logCompanyId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    if (!userId) throw new UserFacingError('No autenticado');
    const companyId = await getActiveCompanyId();
    if (!companyId) throw new UserFacingError('No hay empresa activa');
    logCompanyId = companyId;

    // Verificar que la factura existe y está en borrador
    const invoice = await prisma.salesInvoice.findFirst({
      where: {
        id: id,
        companyId: companyId,
        status: 'DRAFT',
      },
      include: {
        lines: {
          include: {
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                trackStock: true,
                type: true,
              },
            },
          },
        },
        pointOfSale: { select: { number: true, afipEnabled: true } },
        deliveryNotes: {
          where: { status: 'INVOICED' },
          select: { lines: { select: { productId: true, quantity: true } } },
        },
      },
    });

    if (!invoice) {
      throw new UserFacingError('Factura no encontrada o ya está confirmada');
    }

    // Lo entregado con remitos ya salió del stock: la factura sólo descuenta el excedente
    const deliveredLines = invoice.deliveryNotes.flatMap((note) =>
      note.lines.map((line) => ({ productId: line.productId, quantity: Number(line.quantity) })),
    );
    const discountQuantities = quantitiesToDiscount(
      invoice.lines.map((line) => ({ productId: line.productId, quantity: Number(line.quantity) })),
      deliveredLines,
    );

    // PV electrónico: ARCA asigna número y CAE. Un borrador "ya emitido" (con CAE) se confirma sin ARCA.
    // La ventana de fechas se valida antes de la transacción, salvo que un intento anterior pueda
    // haber quedado autorizado en ARCA: ahí hay que poder recuperarlo aunque la fecha ya no entre
    // (si termina pidiendo un CAE nuevo, buildWsfeVoucher vuelve a validar la fecha).
    const needsArca = invoice.pointOfSale.afipEnabled && !invoice.cae;
    if (needsArca && !(await hasRecoverableArcaAttempt(prisma, id))) {
      assertIssueDateInWindow(
        invoice.issueDate,
        resolveConcept(invoice.lines.map((line) => ({ productType: line.product.type }))),
        new Date(),
      );
    }

    // Confirmar y descontar stock en transacción. Las llamadas a ARCA ocurren dentro, con el
    // advisory lock tomado (serializa empresa + punto de venta + tipo): de ahí el timeout amplio.
    const result = await prisma.$transaction(async (tx) => {
      // Actualizar factura (condicional: dos confirmaciones en paralelo no pueden pasar las dos)
      const claimed = await tx.salesInvoice.updateMany({
        where: { id, companyId, status: 'DRAFT' },
        data: { status: 'CONFIRMED' },
      });
      if (claimed.count === 0) throw new UserFacingError('Factura no encontrada o ya está confirmada');

      let reserved: ReservedArcaNumber | null = null;
      if (needsArca) {
        reserved = await reserveArcaNumber(tx, {
          id,
          companyId,
          pointOfSaleId: invoice.pointOfSaleId,
          pointOfSaleNumber: invoice.pointOfSale.number,
          voucherType: invoice.voucherType,
        });
      }
      // Se lee después de reservar: las notas de stock y el asiento usan el fullNumber de ARCA
      const updatedInvoice = await tx.salesInvoice.findUniqueOrThrow({ where: { id } });

      // ND no afecta stock (ajuste financiero)
      // NC restaura stock, Factura descuenta stock
      const isND = isDebitNote(invoice.voucherType);
      const isNC = isCreditNote(invoice.voucherType);

      // Facturas desde presupuestos: se cuenta lo facturado (y se vuelve a validar lo pendiente)
      if (!isND && !isNC) {
        await applyQuoteInvoicing(
          tx,
          { companyId, customerId: invoice.customerId, currency: invoice.currency },
          invoice.lines,
          1,
          { draftSavedAt: invoice.updatedAt },
        );
      }

      if (!isND) {
        for (const [index, line] of invoice.lines.entries()) {
          const quantityToHandle = isNC ? line.quantity : new Prisma.Decimal(discountQuantities[index]);
          if (line.product.trackStock && !quantityToHandle.isZero()) {
            // Buscar almacén principal (o el primero disponible)
            const warehouse = await tx.warehouse.findFirst({
              where: {
                companyId: companyId,
                isActive: true,
              },
              orderBy: {
                createdAt: 'asc',
              },
            });

            if (!warehouse) {
              throw new UserFacingError('No hay almacenes disponibles para gestionar stock');
            }

            if (isNC) {
              // NC de venta: restaurar stock (devuelve productos)
              await tx.warehouseStock.upsert({
                where: {
                  warehouseId_productId: {
                    warehouseId: warehouse.id,
                    productId: line.productId,
                  },
                },
                update: {
                  quantity: { increment: quantityToHandle },
                  availableQty: { increment: quantityToHandle },
                },
                create: {
                  warehouseId: warehouse.id,
                  productId: line.productId,
                  quantity: quantityToHandle,
                  reservedQty: 0,
                  availableQty: quantityToHandle,
                },
              });

              await tx.stockMovement.create({
                data: {
                  companyId: companyId,
                  productId: line.productId,
                  warehouseId: warehouse.id,
                  type: 'RETURN',
                  quantity: quantityToHandle,
                  referenceType: 'sales_invoice',
                  referenceId: invoice.id,
                  notes: `NC Venta ${updatedInvoice.fullNumber}`,
                  date: new Date(),
                  createdBy: userId,
                },
              });
            } else {
              // Factura normal: descontar stock
              const warehouseStock = await tx.warehouseStock.findUnique({
                where: {
                  warehouseId_productId: {
                    warehouseId: warehouse.id,
                    productId: line.productId,
                  },
                },
              });

              const currentStock = warehouseStock?.quantity || new Prisma.Decimal(0);

              if (currentStock.lessThan(quantityToHandle)) {
                throw new UserFacingError(
                  `Stock insuficiente para ${line.product.name}. Disponible: ${currentStock}, Requerido: ${quantityToHandle}`
                );
              }

              await tx.warehouseStock.upsert({
                where: {
                  warehouseId_productId: {
                    warehouseId: warehouse.id,
                    productId: line.productId,
                  },
                },
                update: {
                  quantity: { decrement: quantityToHandle },
                  availableQty: { decrement: quantityToHandle },
                },
                create: {
                  warehouseId: warehouse.id,
                  productId: line.productId,
                  quantity: new Prisma.Decimal(0).minus(quantityToHandle),
                  reservedQty: 0,
                  availableQty: new Prisma.Decimal(0).minus(quantityToHandle),
                },
              });

              await tx.stockMovement.create({
                data: {
                  companyId: companyId,
                  productId: line.productId,
                  warehouseId: warehouse.id,
                  type: 'SALE',
                  quantity: quantityToHandle.negated(),
                  referenceType: 'sales_invoice',
                  referenceId: invoice.id,
                  notes: `Factura ${updatedInvoice.fullNumber}`,
                  date: new Date(),
                  createdBy: userId,
                },
              });
            }
          }
        }
      }

      // Crear asiento contable automáticamente
      try {
        const journalEntryId = await createJournalEntryForSalesInvoice(id, companyId, tx);

        if (journalEntryId) {
          // Actualizar factura con referencia al asiento contable
          await tx.salesInvoice.update({
            where: { id: id },
            data: { journalEntryId },
          });

          logger.info('Asiento contable generado para factura de venta', {
            data: { invoiceId: id, journalEntryId },
          });
        }
      } catch (error) {
        // Re-lanzar errores de período bloqueado (el usuario debe saberlo)
        if (error instanceof Error && error.message.includes('período está cerrado')) {
          throw new UserFacingError(error.message);
        }
        logger.warn('No se pudo generar asiento contable para factura de venta', {
          data: { invoiceId: id, error },
        });
      }

      // Auto-compensar NC contra facturas/ND pendientes del mismo cliente
      if (isCreditNote(updatedInvoice.voucherType)) {
        await applySalesCreditNote(tx, {
          id: updatedInvoice.id,
          total: updatedInvoice.total,
          customerId: updatedInvoice.customerId,
          originalInvoiceId: updatedInvoice.originalInvoiceId,
        }, companyId);
      }

      // Último paso: pedir el CAE. Si ARCA rechaza, se revierte todo lo anterior.
      const authorization = reserved ? await authorizeReservedInvoice(tx, id, reserved) : null;

      return {
        id: updatedInvoice.id,
        fullNumber: updatedInvoice.fullNumber,
        cae: authorization?.cae ?? invoice.cae,
      };
    }, { timeout: 60_000, maxWait: 10_000 });

    logger.info('Factura confirmada y stock descontado', {
      data: {
        invoiceId: id,
        fullNumber: result.fullNumber,
        cae: result.cae,
        companyId,
        userId,
      },
    });

    revalidatePath('/dashboard/commercial/invoices');
    revalidatePath(`/dashboard/commercial/invoices/${id}`);
    revalidatePath('/dashboard/commercial/stock');
    return { success: true, id: result.id, fullNumber: result.fullNumber, cae: result.cae };
  } catch (error) {
    // Errores de ARCA (rechazo, validación, credencial, número tomado): la transacción ya se
    // revirtió y la factura sigue en borrador sin número; se informan sin tirar.
    const failure = arcaFailure(error);
    if (failure) {
      logger.warn('ARCA no autorizó la factura', { data: { id, companyId: logCompanyId, error: failure.error } });
      return { success: false, ...failure };
    }

    unstable_rethrow(error);
    if (error instanceof UserFacingError) return { success: false, error: error.message };

    logger.error('Error al confirmar factura', {
      data: { id, companyId: logCompanyId, error },
    });
    return { success: false, error: 'Error al confirmar la factura' };
  }
}

// Obtener tipos de comprobante permitidos según cliente seleccionado
export async function getAllowedVoucherTypesForCustomer(customerId: string) {
  await checkPermission('commercial.invoices', 'view', { redirect: true });
  const authUserId = await getCurrentUserId();
  if (!authUserId) throw new Error('No autenticado');

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Obtener condición fiscal del cliente
    const customer = await prisma.contractor.findFirst({
      where: {
        id: customerId,
        companyId: companyId,
      },
      select: {
        taxCondition: true,
      },
    });

    if (!customer) {
      throw new Error('Cliente no encontrado');
    }

    // Obtener condición fiscal de la empresa
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { taxStatus: true },
    });

    if (!company) {
      throw new Error('Empresa no encontrada');
    }

    // Mapear y obtener tipos permitidos
    const emisorTaxCondition = mapTaxStatusToCustomerTaxCondition(company.taxStatus);
    const receptorTaxCondition = customer.taxCondition;

    const { getAllowedVoucherTypes } = await import('../shared/afip-validation');
    const allowedTypes = getAllowedVoucherTypes(emisorTaxCondition, receptorTaxCondition);

    return allowedTypes;
  } catch (error) {
    logger.error('Error al obtener tipos de comprobante permitidos', {
      data: { customerId, companyId, error },
    });
    throw error;
  }
}

// Actualizar factura en borrador
export async function updateInvoice(id: string, data: unknown): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.invoices', 'update', { redirect: true });

  let logCompanyId: string | null = null;
  return toActionResult(
    async () => {
    const userId = await getCurrentUserId();
    if (!userId) throw new UserFacingError('No autenticado');
    const companyId = await getActiveCompanyId();
    if (!companyId) throw new UserFacingError('No hay empresa activa');
    logCompanyId = companyId;

    const parsed = createInvoiceSchema.safeParse(data);
    if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);
    const validatedData = parsed.data;

    // Líneas traídas de presupuestos: mismo cliente, presupuesto aceptado y dentro de lo pendiente
    await assertQuoteLinesInvoiceable(
      prisma,
      { companyId, customerId: validatedData.customerId, currency: validatedData.currency },
      validatedData.lines,
    );

    // Verificar que la factura existe y está en borrador
    const invoice = await prisma.salesInvoice.findFirst({
      where: { id, companyId, status: 'DRAFT' },
    });

    if (!invoice) {
      throw new UserFacingError('Factura no encontrada o no está en borrador');
    }

    // Una factura ya emitida (con CAE) se corrige con updateIssuedInvoice (número, CAE y tipo incluidos)
    if (invoice.cae) {
      throw new UserFacingError('La factura cambió: recargá la página y volvé a editarla');
    }

    // Un intento en ARCA aprobado o sin respuesta se recupera al confirmar: editarlo lo perdería
    if (await hasRecoverableArcaAttempt(prisma, id)) {
      throw new UserFacingError(PENDING_ARCA_AUTHORIZATION_ERROR);
    }

    // Calcular totales (Factura B: precios con IVA incluido; USD: se convierten a pesos al TC de emisión)
    const amounts = computeInvoiceAmounts({
      voucherType: validatedData.voucherType,
      currency: validatedData.currency,
      exchangeRate: validatedData.exchangeRate,
      globalDiscountPercent: validatedData.globalDiscountPercent,
      globalDiscountAmount: validatedData.globalDiscountAmount,
      lines: validatedData.lines,
    });

    const { header, lines: linesData } = invoiceAmountsRecord(validatedData, amounts);

    const result = await prisma.$transaction(async (tx) => {
      await tx.salesInvoiceLine.deleteMany({ where: { invoiceId: id } });

      return tx.salesInvoice.update({
        where: { id },
        data: {
          customerId: validatedData.customerId,
          voucherType: validatedData.voucherType as any,
          issueDate: validatedData.issueDate,
          dueDate: validatedData.dueDate,
          ...header,
          notes: validatedData.notes,
          internalNotes: validatedData.internalNotes,
          lines: { create: linesData },
        },
        include: { lines: true, customer: true, pointOfSale: true },
      });
    });

    logger.info('Factura actualizada', {
      data: { invoiceId: id, fullNumber: invoice.fullNumber, companyId, userId },
    });

    revalidatePath('/dashboard/commercial/invoices');
    revalidatePath(`/dashboard/commercial/invoices/${id}`);
    return { id: result.id };
    },
    'Error al actualizar la factura',
    (error) => logger.error('Error al actualizar factura', { data: { id, companyId: logCompanyId, error } }),
  );
}

// Anular factura (con devolución de stock si estaba confirmada)
export async function cancelInvoice(id: string): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.invoices', 'delete', { redirect: true });

  let logCompanyId: string | null = null;
  return toActionResult(
    async () => {
    const userId = await getCurrentUserId();
    if (!userId) throw new UserFacingError('No autenticado');
    const companyId = await getActiveCompanyId();
    if (!companyId) throw new UserFacingError('No hay empresa activa');
    logCompanyId = companyId;

    const invoice = await prisma.salesInvoice.findFirst({
      where: { id, companyId, status: { not: 'CANCELLED' } },
      include: {
        generatedByReceipt: { select: { fullNumber: true } },
        receiptItems: {
          where: { receipt: { status: 'CONFIRMED' } },
          select: { receipt: { select: { fullNumber: true } } },
        },
        lines: true,
      },
    });

    if (!invoice) {
      throw new UserFacingError('Factura no encontrada o ya está anulada');
    }

    // ND/NC por diferencia de cambio: se anula con su recibo (que también revierte la imputación)
    const generatedBlocker = generatedDocumentCancelBlocker(invoice.generatedByReceipt);
    if (generatedBlocker) throw new UserFacingError(generatedBlocker);

    const receiptsBlocker = getInvoiceCancellationBlocker(invoice.receiptItems.map((item) => item.receipt.fullNumber));
    if (receiptsBlocker) throw new UserFacingError(receiptsBlocker);

    // Autorizado por ARCA: no se anula (un borrador "ya emitido" todavía sin confirmar sí)
    if (invoice.status !== 'DRAFT' && invoice.cae) {
      throw new UserFacingError('Un comprobante autorizado por ARCA no se anula: emití una nota de crédito');
    }

    // Borrador con un intento en ARCA aprobado o sin respuesta: anularlo dejaría el CAE sin registro
    if (invoice.status === 'DRAFT' && !invoice.cae && (await hasRecoverableArcaAttempt(prisma, id))) {
      throw new UserFacingError(PENDING_ARCA_AUTHORIZATION_ERROR);
    }

    const wasConfirmed = invoice.status !== 'DRAFT';

    const result = await prisma.$transaction(async (tx) => {
      // Condicional: dos anulaciones en paralelo no pueden revertir dos veces
      const claimed = await tx.salesInvoice.updateMany({
        where: { id, companyId, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED' },
      });
      if (claimed.count === 0) throw new UserFacingError('Factura no encontrada o ya está anulada');
      const updatedInvoice = await tx.salesInvoice.findUniqueOrThrow({ where: { id } });

      // Devolver al presupuesto lo que esta factura había facturado
      if (wasConfirmed && !isDebitNote(invoice.voucherType) && !isCreditNote(invoice.voucherType)) {
        await applyQuoteInvoicing(tx, { companyId, customerId: invoice.customerId, currency: invoice.currency }, invoice.lines, -1);
      }

      // Los remitos facturados vuelven a Aceptado: la mercadería se entregó y se puede volver a facturar
      await tx.deliveryNote.updateMany({
        where: { salesInvoiceId: id, companyId },
        data: { status: 'ACCEPTED', salesInvoiceId: null },
      });

      if (wasConfirmed) {
        await revertInvoiceStock(tx, { id, companyId, userId, fullNumber: invoice.fullNumber });
        await releaseCreditNoteApplications(tx, id);
      }

      if (invoice.journalEntryId) {
        await reverseJournalEntryForDocument(
          {
            entryId: invoice.journalEntryId,
            companyId,
            userId,
            description: `Anulación de comprobante de venta ${invoice.fullNumber}`,
          },
          tx,
        );
      }

      return updatedInvoice;
    });

    logger.info('Factura anulada', {
      data: {
        invoiceId: id,
        fullNumber: invoice.fullNumber,
        stockRestored: wasConfirmed,
        companyId,
        userId,
      },
    });

    revalidatePath('/dashboard/commercial/invoices');
    revalidatePath(`/dashboard/commercial/invoices/${id}`);
    revalidatePath('/dashboard/commercial/stock');
    return { id: result.id };
    },
    'Error al anular la factura',
    (error) => logger.error('Error al anular factura', { data: { id, companyId: logCompanyId, error } }),
  );
}

/**
 * Deshace los movimientos de stock que generó el comprobante, con su signo:
 * una factura devuelve la mercadería al almacén y una NC la vuelve a sacar.
 */
async function revertInvoiceStock(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  invoice: { id: string; companyId: string; userId: string; fullNumber: string },
) {
  const movements = await tx.stockMovement.findMany({
    where: { companyId: invoice.companyId, referenceId: invoice.id, referenceType: 'sales_invoice' },
    select: { warehouseId: true, productId: true, quantity: true, product: { select: { name: true } } },
  });

  const reversals = netMovementReversals(movements.map((m) => ({ ...m, quantity: Number(m.quantity) })));

  for (const { warehouseId, productId, quantity } of reversals) {
    const stock = await tx.warehouseStock.upsert({
      where: { warehouseId_productId: { warehouseId, productId } },
      update: { quantity: { increment: quantity }, availableQty: { increment: quantity } },
      create: { warehouseId, productId, quantity, reservedQty: 0, availableQty: quantity },
      select: { quantity: true },
    });

    if (quantity < 0 && stock.quantity.isNegative()) {
      const name = movements.find((m) => m.productId === productId)?.product.name;
      throw new UserFacingError(`Stock insuficiente para anular: faltan ${stock.quantity.abs()} unidades de ${name}`);
    }

    await tx.stockMovement.create({
      data: {
        companyId: invoice.companyId,
        productId,
        warehouseId,
        type: 'ADJUSTMENT',
        quantity,
        referenceType: 'sales_invoice_cancel',
        referenceId: invoice.id,
        notes: `Anulación de comprobante ${invoice.fullNumber}`,
        date: new Date(),
        createdBy: invoice.userId,
      },
    });
  }
}
