import 'server-only';

import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/shared/lib/prisma';
import {
  invoicedQtyCountError,
  nextQuoteStatusAfterInvoicing,
  quoteLineInvoiceError,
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
      throw new Error('La misma línea de presupuesto está cargada dos veces');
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
    if (!quoteLine) throw new Error('Línea de presupuesto no encontrada');
    const error = quoteLineInvoiceError(
      {
        quote: quoteLine.quote,
        line: { ...toBillingState(quoteLine), productId: quoteLine.productId },
        requestedQty: invoiceLine.quantity,
        productId: invoiceLine.productId,
      },
      ctx,
    );
    if (error) throw new Error(error);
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
): Promise<void> {
  if (direction === 1) {
    await assertQuoteLinesInvoiceable(tx, ctx, lines);
  }
  const grouped = groupByQuoteLine(lines);
  if (grouped.size === 0) return;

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
    if (countError) throw new Error(countError);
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
