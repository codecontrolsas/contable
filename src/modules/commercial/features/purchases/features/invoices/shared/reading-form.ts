import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';
import type { PurchaseInvoiceReading, ReadPurchaseInvoiceResult } from '../create/reading.types';
import type { ProductSelectItem, SupplierSelectItem } from '../list/actions.server';
import { purchaseFormFromReading } from './from-reading';
import { normalizePointOfSale } from '@/shared/utils/point-of-sale';
import type { PurchaseInvoiceFormInput } from './validators';

type ReadingData = Extract<ReadPurchaseInvoiceResult, { ok: true }>['data'];

const FOREIGN_CURRENCIES: Partial<Record<NonNullable<ReadInvoice['currency']>, string>> = {
  USD: 'dólares',
  OTHER: 'moneda extranjera',
};

/** Une la respuesta del lector con el archivo y la deja lista para el formulario. */
export function buildReading(
  file: File,
  data: ReadingData,
  suppliers: SupplierSelectItem[],
  products: ProductSelectItem[],
  exchangeRate?: number
): PurchaseInvoiceReading {
  const { reading, companyTaxId, duplicate } = data;
  const result = purchaseFormFromReading(reading, {
    companyTaxId,
    suppliers,
    products,
    exchangeRate,
  });
  const foreignCurrency = (reading.currency && FOREIGN_CURRENCIES[reading.currency]) ?? null;
  const usedRate = exchangeRate ?? reading.exchangeRate;
  const currencyNotice = `No pudimos confirmar la moneda: tomamos los importes en ${foreignCurrency ?? 'pesos'}. Revisala en el archivo.`;

  return {
    ...result,
    file,
    printedTotal: result.values.printedTotal ? Number(result.values.printedTotal) : null,
    notices: result.review.includes('currency')
      ? [currencyNotice, ...result.notices]
      : result.notices,
    // La condición fiscal solo se propone si estaba impresa.
    newSupplier: result.newSupplier && {
      ...result.newSupplier,
      taxId: result.newSupplier.taxId.replace(/^(\d{2})(\d{8})(\d)$/, '$1-$2-$3'),
      taxCondition: reading.issuer.taxCondition,
    },
    duplicate,
    foreignCurrency,
    exchangeRate:
      foreignCurrency && usedRate !== null && !result.needsExchangeRate
        ? { value: usedRate, isFromFile: exchangeRate === undefined }
        : null,
    convert: (rate, currentSuppliers) =>
      buildReading(file, data, currentSuppliers, products, rate),
  };
}

/** Carga a mano con el archivo a la vista: nada leído, pero el archivo se adjunta igual. */
export function manualReading(file: File): PurchaseInvoiceReading {
  const reading: PurchaseInvoiceReading = {
    file,
    values: null,
    printedTotal: null,
    review: [],
    lineReview: [],
    notices: [],
    newSupplier: null,
    wrongCompany: null,
    duplicate: null,
    foreignCurrency: null,
    exchangeRate: null,
    needsExchangeRate: false,
    convert: () => reading,
  };
  return reading;
}

/**
 * Valores iniciales del formulario. Lo que no se leyó queda vacío: nunca toma los valores por
 * defecto de la carga manual (Factura A, fecha de hoy).
 */
export function initialValuesFromReading(
  values: Partial<PurchaseInvoiceFormInput>
): Partial<PurchaseInvoiceFormInput> {
  return {
    supplierId: values.supplierId ?? '',
    voucherType: values.voucherType ?? '',
    originalInvoiceId: '',
    purchaseOrderId: '',
    pointOfSale: values.pointOfSale ?? '',
    number: values.number ?? '',
    issueDate: values.issueDate,
    dueDate: values.dueDate,
    cae: values.cae ?? '',
    notes: values.notes ?? '',
    lines: values.lines ?? [],
    perceptions: values.perceptions ?? [],
    printedTotal: values.printedTotal,
  };
}

type InvoiceIdentity = Partial<
  Pick<PurchaseInvoiceFormInput, 'supplierId' | 'voucherType' | 'pointOfSale' | 'number'>
>;

/** Si el formulario sigue siendo el comprobante que se leyó: mismo proveedor, tipo y número. */
export function isReadInvoice(read: InvoiceIdentity, current: InvoiceIdentity): boolean {
  const identity = ({ supplierId, voucherType, pointOfSale, number }: InvoiceIdentity) =>
    [supplierId ?? '', voucherType ?? '', normalizePointOfSale(pointOfSale ?? ''), number ?? ''].join();
  return identity(read) === identity(current);
}

/** Observaciones con la nota del tipo de cambio: reemplaza la anterior y conserva lo escrito. */
export function mergeExchangeNote(
  current: string | undefined,
  previousNote: string | undefined,
  nextNote: string | undefined
): string {
  const text = current ?? '';
  if (!nextNote) return text;
  if (previousNote && text.includes(previousNote)) {
    return text.replace(previousNote, () => nextNote);
  }
  return text.trim() ? `${text}\n${nextNote}` : nextNote;
}

/** Lista de proveedores con los recién creados, sin repetir los que ya llegaron del servidor. */
export function withCreatedSuppliers(
  suppliers: SupplierSelectItem[],
  created: SupplierSelectItem[]
): SupplierSelectItem[] {
  const known = new Set(suppliers.map((supplier) => supplier.id));
  return [...suppliers, ...created.filter((supplier) => !known.has(supplier.id))];
}
