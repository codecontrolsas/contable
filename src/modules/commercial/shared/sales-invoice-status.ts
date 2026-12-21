import type { prisma } from '@/shared/lib/prisma';
import type { SalesInvoiceStatus } from '@/generated/prisma/enums';

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Estado de una factura de venta según lo cobrado (recibos confirmados + NC aplicadas).
 * Al anular un recibo, una factura puede volver a quedar pendiente.
 */
export function resolveInvoiceStatusByPaidAmount(total: number, paid: number): SalesInvoiceStatus {
  // En centavos: sumar importes Decimal en punto flotante puede quedar apenas por debajo del total
  const paidCents = Math.round(paid * 100);
  if (paidCents >= Math.round(total * 100)) return 'PAID';
  if (paidCents > 0) return 'PARTIAL_PAID';
  return 'CONFIRMED';
}

/**
 * Una factura con cobros confirmados no se anula: primero hay que anular los recibos.
 * Devuelve el mensaje de error, o null si no hay bloqueo.
 */
export function getInvoiceCancellationBlocker(receiptNumbers: string[]): string | null {
  if (receiptNumbers.length === 0) return null;
  const numbers = [...new Set(receiptNumbers)].join(', ');
  return `No se puede anular: tiene cobros registrados (${numbers}). Anulá primero esos recibos desde Tesorería → Recibos.`;
}

/**
 * Recalcula el estado de un comprobante de venta con lo que tiene cobrado o compensado.
 * Para una NC, lo compensado es lo que ya se aplicó a facturas. No toca los anulados.
 */
export async function recalculateSalesInvoiceStatus(tx: TransactionClient, id: string): Promise<void> {
  const [invoice, receipts, received, given] = await Promise.all([
    tx.salesInvoice.findUnique({ where: { id }, select: { total: true, status: true } }),
    tx.receiptItem.aggregate({
      where: { invoiceId: id, receipt: { status: 'CONFIRMED' } },
      _sum: { amount: true },
    }),
    tx.salesCreditNoteApplication.aggregate({ where: { invoiceId: id }, _sum: { amount: true } }),
    tx.salesCreditNoteApplication.aggregate({ where: { creditNoteId: id }, _sum: { amount: true } }),
  ]);
  if (!invoice || invoice.status === 'CANCELLED') return;

  const paid = [receipts, received, given].reduce((sum, { _sum }) => sum + Number(_sum.amount ?? 0), 0);
  await tx.salesInvoice.update({
    where: { id },
    data: { status: resolveInvoiceStatusByPaidAmount(Number(invoice.total), paid) },
  });
}

/**
 * Al anular un comprobante, deshace las compensaciones entre NC y facturas en las que participa
 * y recalcula el estado de la otra parte.
 */
export async function releaseCreditNoteApplications(tx: TransactionClient, id: string): Promise<void> {
  const where = { OR: [{ creditNoteId: id }, { invoiceId: id }] };
  const applications = await tx.salesCreditNoteApplication.findMany({
    where,
    select: { creditNoteId: true, invoiceId: true },
  });
  if (applications.length === 0) return;

  await tx.salesCreditNoteApplication.deleteMany({ where });

  const counterparts = new Set(applications.map((a) => (a.creditNoteId === id ? a.invoiceId : a.creditNoteId)));
  for (const counterpart of counterparts) {
    await recalculateSalesInvoiceStatus(tx, counterpart);
  }
}
