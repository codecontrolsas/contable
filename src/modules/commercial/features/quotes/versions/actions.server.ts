'use server';

import moment from 'moment';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { nextQuoteStatusAfterInvoicing } from '@/modules/commercial/shared/quote-invoicing';
import { lockQuotes } from '@/modules/commercial/shared/quote-invoicing.server';
import { computeQuoteAmounts } from '../shared/quote-calculations';
import {
  amendmentError,
  applyAmendment,
  describeVersionChanges,
  quoteVersionInputSchema,
  type QuoteVersionSnapshotLine,
  type VersionLineChange,
} from '../shared/quote-versions';

const QUOTE_PATH = '/dashboard/company/commercial/quotes';

const LINE_SELECT = {
  id: true,
  productId: true,
  description: true,
  billingMode: true,
  quantity: true,
  unitPrice: true,
  vatRate: true,
  discountPercent: true,
  discountAmount: true,
  subtotal: true,
  vatAmount: true,
  total: true,
  invoicedQty: true,
} as const;

type LineRow = Prisma.QuoteLineGetPayload<{ select: typeof LINE_SELECT }>;

const toSnapshotLine = (line: LineRow): QuoteVersionSnapshotLine => ({
  id: line.id,
  productId: line.productId,
  description: line.description,
  billingMode: line.billingMode,
  quantity: Number(line.quantity),
  unitPrice: Number(line.unitPrice),
  vatRate: Number(line.vatRate),
  discountPercent: line.discountPercent != null ? Number(line.discountPercent) : null,
  discountAmount: line.discountAmount != null ? Number(line.discountAmount) : null,
  subtotal: Number(line.subtotal),
  vatAmount: Number(line.vatAmount),
  total: Number(line.total),
  invoicedQty: Number(line.invoicedQty),
});

/**
 * Nueva versión de un presupuesto aceptado: agrega cantidad y/o cambia precios.
 * Guarda la versión anterior como historial y queda aceptada directamente.
 */
export async function createQuoteVersion(
  quoteId: string,
  rawInput: { changes: VersionLineChange[]; reason?: string },
) {
  await checkPermission('commercial.quotes', 'update', { redirect: true });
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('No autenticado');
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const parsed = quoteVersionInputSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    const input = parsed.data;

    // Todo dentro de la transacción y con el presupuesto bloqueado: una factura que se confirma o
    // anula en paralelo espera, y el estado se decide con lo facturado real
    const nextVersion = await prisma.$transaction(async (tx) => {
      await lockQuotes(tx, [quoteId]);
      const quote = await tx.quote.findFirst({
        where: { id: quoteId, companyId },
        select: {
          id: true,
          status: true,
          version: true,
          subtotal: true,
          vatAmount: true,
          total: true,
          globalDiscountPercent: true,
          globalDiscountAmount: true,
          lines: { select: LINE_SELECT, orderBy: { id: 'asc' } },
        },
      });
      if (!quote) throw new Error('Presupuesto no encontrado');
      if (quote.status !== 'ACCEPTED' && quote.status !== 'COMPLETED') {
        throw new Error('Solo se pueden versionar presupuestos aceptados o completados');
      }

      const before = quote.lines.map(toSnapshotLine);
      const error = amendmentError(before, input.changes);
      if (error) throw new Error(error);

      const after = applyAmendment(before, input.changes);
      const amounts = computeQuoteAmounts({
        lines: after,
        globalDiscountPercent: quote.globalDiscountPercent != null ? Number(quote.globalDiscountPercent) : null,
        globalDiscountAmount: quote.globalDiscountAmount != null ? Number(quote.globalDiscountAmount) : null,
      });
      // Una versión siempre reabre; el completado automático decide si vuelve a cerrar
      const status = nextQuoteStatusAfterInvoicing('ACCEPTED', false, after);

      await tx.quoteVersion.create({
        data: {
          quoteId: quote.id,
          version: quote.version,
          lines: before as unknown as Prisma.InputJsonValue,
          subtotal: quote.subtotal,
          vatAmount: quote.vatAmount,
          total: quote.total,
          reason: input.reason?.trim() || null,
          createdBy: userId,
        },
      });

      for (const line of after) {
        const prev = before.find((l) => l.id === line.id);
        if (prev && prev.quantity === line.quantity && prev.unitPrice === line.unitPrice) continue;
        await tx.quoteLine.update({
          where: { id: line.id },
          data: {
            quantity: new Prisma.Decimal(line.quantity),
            unitPrice: new Prisma.Decimal(line.unitPrice),
            subtotal: new Prisma.Decimal(line.subtotal),
            vatAmount: new Prisma.Decimal(line.vatAmount),
            total: new Prisma.Decimal(line.total),
          },
        });
      }

      await tx.quote.update({
        where: { id: quote.id },
        data: {
          version: quote.version + 1,
          closedManually: false,
          status,
          subtotal: new Prisma.Decimal(amounts.subtotal),
          vatAmount: new Prisma.Decimal(amounts.vatAmount),
          total: new Prisma.Decimal(amounts.total),
          totalBeforeDiscount: new Prisma.Decimal(amounts.totalBeforeDiscount),
          discountTotal: new Prisma.Decimal(amounts.discountTotal),
        },
      });
      return quote.version + 1;
    });

    logger.info('Nueva versión de presupuesto', {
      data: { quoteId, companyId, version: nextVersion },
    });
    revalidatePath(`${QUOTE_PATH}/${quoteId}`);
    return { success: true, version: nextVersion };
  } catch (error) {
    logger.error('Error al crear versión de presupuesto', { data: { quoteId, companyId, error } });
    if (error instanceof Error) throw error;
    throw new Error('Error al crear la versión del presupuesto');
  }
}

/** Finaliza un presupuesto aceptado aunque queden pendientes (cierra la relación). */
export async function finalizeQuote(quoteId: string) {
  await checkPermission('commercial.quotes', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const result = await prisma.quote.updateMany({
      where: { id: quoteId, companyId, status: 'ACCEPTED' },
      data: { status: 'COMPLETED', closedManually: true },
    });
    if (result.count === 0) throw new Error('Solo se pueden finalizar presupuestos aceptados');

    logger.info('Presupuesto finalizado', { data: { quoteId, companyId } });
    revalidatePath(`${QUOTE_PATH}/${quoteId}`);
    return { success: true };
  } catch (error) {
    logger.error('Error al finalizar presupuesto', { data: { quoteId, companyId, error } });
    if (error instanceof Error) throw error;
    throw new Error('Error al finalizar el presupuesto');
  }
}

/** Historial de versiones anteriores, con lo que cambió respecto de la siguiente. */
export async function getQuoteVersions(quoteId: string) {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, companyId },
      select: {
        lines: { select: LINE_SELECT, orderBy: { id: 'asc' } },
        versions: { orderBy: { version: 'asc' } },
      },
    });
    if (!quote) throw new Error('Presupuesto no encontrado');

    const userIds = [...new Set(quote.versions.map((v) => v.createdBy))].filter((id) =>
      /^[0-9a-f-]{36}$/i.test(id),
    );
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, firstName: true, lastName: true },
    });
    const userName = (id: string) => {
      const user = users.find((u) => u.id === id);
      if (!user) return '';
      return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name;
    };

    const current = quote.lines.map(toSnapshotLine);
    return quote.versions.map((version, i) => {
      const lines = version.lines as unknown as QuoteVersionSnapshotLine[];
      const next = quote.versions[i + 1];
      const nextLines = next ? (next.lines as unknown as QuoteVersionSnapshotLine[]) : current;
      return {
        version: version.version,
        createdAt: moment(version.createdAt).toISOString(),
        createdBy: userName(version.createdBy),
        reason: version.reason,
        total: Number(version.total),
        lines,
        changes: describeVersionChanges(lines, nextLines),
      };
    });
  } catch (error) {
    logger.error('Error al obtener versiones de presupuesto', { data: { quoteId, companyId, error } });
    throw new Error('Error al obtener el historial de versiones');
  }
}
