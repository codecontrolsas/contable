import { productPriceForInvoice } from '@/modules/commercial/shared/exchange-difference';
import { PRINTED_TOTAL_TOLERANCE, type TotalCheck } from '@/modules/commercial/shared/document-reading/types';
import { computeInvoiceAmounts } from './invoice-calculations';
import { saleCatalogValues, type SaleCatalogFields } from './sale-product-fill';
import type { IssuedFields, SaleProductItem, SaleReadingResult } from './sale-from-reading';
import { VOUCHER_TYPE_LABELS, type InvoiceFormInput } from './validators';

/** Una factura ya emitida puede ser cualquier factura, nota de crédito o de débito; nunca un recibo. */
export const ISSUED_VOUCHER_TYPES = Object.entries(VOUCHER_TYPE_LABELS).filter(
  ([value]) => value !== 'RECIBO'
);

type FormValues = Partial<InvoiceFormInput>;

/**
 * Valores iniciales del formulario en modo "ya emitida": lo leído (si hay) sobre los valores de
 * la carga manual. Lo que no se leyó queda vacío; no se completa con un valor estimado.
 */
export function issuedFormValues(
  base: FormValues,
  issued: IssuedFields,
  reading?: Pick<SaleReadingResult, 'values' | 'printedTotal'>
): FormValues {
  const values = reading?.values ?? {};
  return {
    ...base,
    ...values,
    exchangeRate: values.exchangeRate ?? base.exchangeRate,
    globalDiscountAmount: values.globalDiscountAmount ?? base.globalDiscountAmount,
    issuedNumber: issued.number,
    cae: issued.cae,
    caeExpiryDate: issued.caeExpiryDate,
    printedTotal: reading?.printedTotal != null ? String(reading.printedTotal) : '',
  };
}

const toAmount = (value: string | undefined): number | null => {
  const amount = Number(value ?? '');
  return value?.trim() && Number.isFinite(amount) && amount > 0 ? amount : null;
};

/** Datos para `createIssuedInvoice`: el número, el CAE y el total impreso van aparte de la factura. */
export function issuedInvoiceInput(data: InvoiceFormInput) {
  const { issuedNumber, cae, caeExpiryDate, printedTotal, ...invoice } = data;
  return {
    ...invoice,
    number: issuedNumber ?? '',
    cae: cae || null,
    // Sin CAE no hay vencimiento: el servidor pide los dos o ninguno.
    caeExpiryDate: cae ? (caeExpiryDate ?? null) : null,
    printedTotal: toAmount(printedTotal),
  };
}

type LineAmountFields = 'quantity' | 'unitPrice' | 'vatRate' | 'discountPercent' | 'discountAmount';
/** Lo que hace falta para el total; admite los valores a medio cargar de `useWatch`. */
type AmountValues = Pick<
  FormValues,
  'voucherType' | 'globalDiscountPercent' | 'globalDiscountAmount' | 'printedTotal'
> & {
  lines?: (Partial<Pick<InvoiceFormInput['lines'][number], LineAmountFields>> | undefined)[];
};

const parse = (value: string | undefined): number => {
  const parsed = parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};
const parseOrNull = (value: string | undefined): number | null => (value ? parse(value) : null);

/**
 * Compara el total calculado (en la moneda de la factura, como lo guarda el servidor) con el
 * impreso; null si el impreso no se conoce.
 */
export function checkSalePrintedTotal(values: AmountValues): TotalCheck | null {
  const printed = toAmount(values.printedTotal);
  if (printed === null) return null;
  const { total: calculated } = computeInvoiceAmounts({
    voucherType: values.voucherType ?? '',
    // Sin convertir a pesos: el impreso está en la moneda de la factura.
    currency: 'ARS',
    exchangeRate: null,
    globalDiscountPercent: parseOrNull(values.globalDiscountPercent),
    globalDiscountAmount: parseOrNull(values.globalDiscountAmount),
    lines: (values.lines ?? []).map((line) => ({
      quantity: parse(line?.quantity),
      unitPrice: parse(line?.unitPrice),
      vatRate: parse(line?.vatRate),
      discountPercent: parseOrNull(line?.discountPercent),
      discountAmount: parseOrNull(line?.discountAmount),
    })),
  });
  const difference = Math.abs(Math.round((printed - calculated) * 100)) / 100;
  return { calculated, printed, difference, matches: difference <= PRINTED_TOTAL_TOLERANCE };
}

interface LineFillContext {
  isFromReading: boolean;
  /** Lo que completó antes el catálogo en esta línea. */
  filled?: Partial<SaleCatalogFields>;
  currency: string;
  exchangeRate: number | null;
  isTypeC: boolean;
}

/**
 * Valores que toma una línea al elegirle un producto. El precio del catálogo está en pesos: en una
 * factura en dólares se convierte, como en la carga manual. Un precio leído no se toca.
 */
export function lineValuesFromProduct(
  line: SaleCatalogFields,
  product: Pick<SaleProductItem, 'name' | 'salePrice' | 'vatRate'>,
  { isFromReading, filled, currency, exchangeRate, isTypeC }: LineFillContext
): Partial<SaleCatalogFields> {
  const values = saleCatalogValues(line, product, isFromReading, filled);
  return {
    ...values,
    ...(values.unitPrice !== undefined && {
      unitPrice: productPriceForInvoice(Number(product.salePrice), currency, exchangeRate),
    }),
    ...(values.vatRate !== undefined && isTypeC && { vatRate: '0' }),
  };
}
