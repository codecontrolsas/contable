import type { OfferedAlternative } from '@/modules/commercial/shared/document-reading/types';
import type { ReadInvoice } from '@/shared/lib/document-ai';

export type ReadSalesInvoiceResult =
  | {
      ok: true;
      data: {
        reading: ReadInvoice;
        companyTaxId: string | null;
        duplicate: { id: string; fullNumber: string } | null;
      };
    }
  | { ok: false; error: string; alternative: OfferedAlternative | null };
