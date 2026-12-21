import type { DocumentAiAlternative, ReadInvoice } from '@/shared/lib/document-ai';

/** Alternativa que se le ofrece al usuario; la pantalla la manda de vuelta solo si la autoriza. */
export interface OfferedAlternative {
  id: DocumentAiAlternative;
  label: string;
}

export type ReadPurchaseInvoiceResult =
  | {
      ok: true;
      data: {
        reading: ReadInvoice;
        companyTaxId: string | null;
        duplicate: { id: string; fullNumber: string } | null;
      };
    }
  | { ok: false; error: string; alternative: OfferedAlternative | null };
