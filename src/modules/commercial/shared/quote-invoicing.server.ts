import 'server-only';

import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import {
  invoicedQtyCountError,
  nextQuoteStatusAfterInvoicing,
  quoteLineInvoiceError,
  staleDraftError,
  type QuoteLineBillingState,
} from './quote-invoicing';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = Tx | typeof prisma;

type InvoiceLineRef = { quoteLineId: string | null; productId: string; quantity: number | Prisma.Decimal };
type Ctx = { companyId: string; customerId: string; currency: string };

/** Suma las cantidades de la factura por línea de presupuesto. */
function groupByQuoteLine(lines: InvoiceLineRef[]): Map<string, { quantity: number; productId: string }> {
  const grouped = new Map<string, { quantity: number; productId: string }>();
  for (const line of lines) {
    if (!line.quoteLineId) continue;
    if (grouped.has(line.quoteLineId)) {
      throw new UserFacingError('La misma línea de presupuesto está cargada dos veces');
    }
    grouped.set(line.quoteLineId, { quantity: Number(line.quantity), productId: line.productId });
  }
  return grouped;
}

const toBillingState = (line: {
  billingMode: 'FIXED' | 'CONSUMPTION';
  quantity: Prisma.Decimal;
  invoicedQty: Prisma.Decimal;
}): QuoteLineBillingState => ({
  billingMode: line.billingMode,
  quantity: Number(line.quantity),
  invoicedQty: Number(line.invoicedQty),
});

/**
 * Bloquea las filas de los presupuestos (en orden de id, para no cruzarse) hasta el fin de la
 * transacción. Facturar, anular y crear una versión toman este bloqueo antes de tocar líneas,
 * así no se intercalan y el estado se decide con datos actuales.
 */
export async function lockQuotes(tx: Tx, quoteIds: string[]): Promise<void> {
  const ids = [...new Set(quoteIds)].sort();
  if (ids.length === 0) return;
  await tx.$queryRaw`SELECT id FROM quotes WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
}

/**
 * Verifica que las líneas de presupuesto de una factura se puedan facturar:
 * mismo cliente y empresa, presupuesto aceptado y cantidad dentro de lo pendiente.
 */
export async function assertQuoteLinesInvoiceable(
  db: Db,
  ctx: Ctx,
  lines: InvoiceLineRef[],
): Promise<void> {
  const grouped = groupByQuoteLine(lines);
  if (grouped.size === 0) return;

  const quoteLines = await db.quoteLine.findMany({
    where: { id: { in: [...grouped.keys()] } },
    select: {
      id: true,
      productId: true,
      billingMode: true,
      quantity: true,
      invoicedQty: true,
      quote: { select: { companyId: true, contractorId: true, status: true, number: true, currency: true } },
    },
  });

  for (const [quoteLineId, invoiceLine] of grouped) {
    const quoteLine = quoteLines.find((l) => l.id === quoteLineId);
    if (!quoteLine) throw new UserFacingError('Línea de presupuesto no encontrada');
    const error = quoteLineInvoiceError(
      {
        quote: quoteLine.quote,
        line: { ...toBillingState(quoteLine), productId: quoteLine.productId },
        requestedQty: invoiceLine.quantity,
        productId: invoiceLine.productId,
      },
      ctx,
    );
    if (error) throw new UserFacingError(error);
  }
}

/**
 * Cuenta (direction = 1, al confirmar) o devuelve (direction = -1, al anular) lo facturado
 * en las líneas de presupuesto vinculadas y recalcula el estado de cada presupuesto tocado.
 */
export async function applyQuoteInvoicing(
  tx: Tx,
  ctx: Ctx,
  lines: InvoiceLineRef[],
  direction: 1 | -1,
  opts: { draftSavedAt?: Date } = {},
): Promise<void> {
  const grouped = groupByQuoteLine(lines);
  if (grouped.size === 0) return;

  const linked = await tx.quoteLine.findMany({
    where: { id: { in: [...grouped.keys()] } },
    select: { quoteId: true },
  });
  const linkedQuoteIds = linked.map((l) => l.quoteId);
  await lockQuotes(tx, linkedQuoteIds);

  if (direction === 1) {
    await assertQuoteLinesInvoiceable(tx, ctx, lines);
    if (opts.draftSavedAt) {
      const versions = await tx.quoteVersion.findMany({
        where: { quoteId: { in: linkedQuoteIds }, createdAt: { gt: opts.draftSavedAt } },
        select: { createdAt: true, quote: { select: { number: true } } },
      });
      const stale = staleDraftError(
        opts.draftSavedAt,
        versions.map((v) => ({ quoteNumber: v.quote.number, createdAt: v.createdAt })),
      );
      if (stale) throw new UserFacingError(stale);
    }
  }

  const quoteIds = new Set<string>();
  for (const [quoteLineId, { quantity }] of grouped) {
    const updated = await tx.quoteLine.update({
      where: { id: quoteLineId },
      data: {
        invoicedQty:
          direction === 1
            ? { increment: new Prisma.Decimal(quantity) }
            : { decrement: new Prisma.Decimal(quantity) },
      },
      select: {
        quoteId: true,
        billingMode: true,
        quantity: true,
        invoicedQty: true,
        quote: { select: { number: true } },
      },
    });
    // El UPDATE devuelve la fila ya bloqueada: si otra transacción contó en paralelo, se detecta acá
    const countError = invoicedQtyCountError({ ...toBillingState(updated), quoteNumber: updated.quote.number });
    if (countError) throw new UserFacingError(countError);
    quoteIds.add(updated.quoteId);
  }

  for (const quoteId of quoteIds) {
    const quote = await tx.quote.findFirst({
      where: { id: quoteId, companyId: ctx.companyId },
      select: {
        status: true,
        closedManually: true,
        lines: { select: { billingMode: true, quantity: true, invoicedQty: true } },
      },
    });
    if (!quote) continue;
    const status = nextQuoteStatusAfterInvoicing(
      quote.status,
      quote.closedManually,
      quote.lines.map(toBillingState),
    );
    if (status !== quote.status) {
      await tx.quote.update({ where: { id: quoteId }, data: { status } });
    }
  }
}
