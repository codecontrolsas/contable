import type { SupplierTaxCondition } from '@/generated/prisma/enums';
import type { DocumentAiAlternative, ReadInvoice } from '@/shared/lib/document-ai';
import type { SupplierSelectItem } from '../list/actions.server';
import type { PurchaseReadingResult } from '../shared/from-reading';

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

/** Datos leídos del emisor para darlo de alta; lo que no se leyó va vacío. */
export interface NewSupplierData {
  businessName: string;
  taxId: string;
  taxCondition: SupplierTaxCondition | null;
}

/** Archivo que acompaña al formulario, con lo que se leyó de él. */
export interface PurchaseInvoiceReading
  extends Omit<PurchaseReadingResult, 'values' | 'newSupplier'> {
  /** El original: se adjunta al guardar. */
  file: File;
  /** null: el usuario carga a mano con el archivo a la vista. */
  values: PurchaseReadingResult['values'] | null;
  printedTotal: number | null;
  newSupplier: NewSupplierData | null;
  duplicate: { id: string; fullNumber: string } | null;
  /** Nombre de la moneda si la factura no está en pesos. */
  foreignCurrency: string | null;
  /** Pesos por unidad con los que se convirtió; null si está en pesos o todavía no se conoce. */
  exchangeRate: { value: number; isFromFile: boolean } | null;
  /** Vuelve a armar la lectura con el tipo de cambio que cargó el usuario. */
  convert: (exchangeRate: number, suppliers: SupplierSelectItem[]) => PurchaseInvoiceReading;
}
