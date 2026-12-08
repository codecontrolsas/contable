import { isCreditNote } from '@/modules/commercial/shared/voucher-utils';

type Amount = number | { toString(): string };

export interface InvoiceBalanceInput {
  total: Amount;
  /** Ítems de recibos no anulados */
  receiptItems: Array<{ amount: Amount }>;
  creditNoteApplicationsReceived: Array<{ amount: Amount; creditNoteId: string }>;
  creditDebitNotes: Array<{ id: string; voucherType: string; total: Amount; status: string }>;
}

/** Saldo de una factura de venta: cobros + NC aplicadas (explícitas o vinculadas por factura original) */
export function computeInvoiceBalance(invoice: InvoiceBalanceInput) {
  const total = Number(invoice.total);
  const receiptsPaid = invoice.receiptItems.reduce((sum, item) => sum + Number(item.amount), 0);
  const cnAppliedExplicit = invoice.creditNoteApplicationsReceived.reduce((sum, app) => sum + Number(app.amount), 0);
  // Fallback: NC vinculadas por originalInvoiceId sin registro explícito
  const explicitCNIds = new Set(invoice.creditNoteApplicationsReceived.map((app) => app.creditNoteId));
  const cnLinkedRaw = invoice.creditDebitNotes
    .filter(
      (doc) =>
        isCreditNote(doc.voucherType) &&
        doc.status !== 'DRAFT' &&
        doc.status !== 'CANCELLED' &&
        !explicitCNIds.has(doc.id),
    )
    .reduce((sum, doc) => sum + Number(doc.total), 0);
  const maxFallbackCN = Math.max(0, total - receiptsPaid - cnAppliedExplicit);
  const cnLinked = Math.min(cnLinkedRaw, maxFallbackCN);
  const paidAmount = receiptsPaid + cnAppliedExplicit + cnLinked;
  return { total, paidAmount, pendingAmount: total - paidAmount };
}
