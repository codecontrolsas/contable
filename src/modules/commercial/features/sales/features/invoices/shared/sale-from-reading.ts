import type { CustomerTaxCondition } from '@/generated/prisma/enums';
// Corre en el navegador: de document-ai solo se importan tipos, y no desde su index.
import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';
import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';
import { formatCurrency } from '@/shared/utils/formatters';
import { parseImportedDate } from '@/shared/utils/import-dates';
import {
  readAmount,
  roundTo,
  withPositiveCreditNote,
} from '@/modules/commercial/shared/document-reading/reading-helpers';
import type { getActiveProducts } from '../create/helpers.server';
import type { CustomerSelectItem, InvoiceFormData } from './types';
import { VOUCHER_TYPE_LABELS } from './validators';

export type SaleProductItem = Awaited<ReturnType<typeof getActiveProducts>>[number];

export interface IssuedFields {
  number: string;
  cae: string;
  caeExpiryDate: Date | undefined;
}

export interface NewCustomerData {
  name: string;
  taxId: string;
  taxCondition: CustomerTaxCondition | null;
}

export interface SaleReadingResult {
  values: Partial<InvoiceFormData>;
  issued: IssuedFields;
  /** Datos de la cabecera para revisar: los dudosos y los obligatorios vacíos. */
  review: ReviewField[];
  /** Índices de `values.lines` para revisar. */
  lineReview: number[];
  /** Motivos que impiden guardar desde el archivo. */
  blockers: string[];
  notices: string[];
  newCustomer: NewCustomerData | null;
  /** Número de punto de venta leído que no existe entre los activos, para el aviso con enlace. */
  missingPointOfSale: string | null;
  wrongCompany: 'RECEIVED_BY_US' | 'OTHER_ISSUER' | null;
  printedTotal: number | null;
}

export interface SaleReadingContext {
  companyTaxId: string | null;
  customers: CustomerSelectItem[];
  pointsOfSale: { id: string; number: number; afipEnabled: boolean }[];
  products: SaleProductItem[];
}

type ReadLine = ReadInvoice['lines'][number];

/** Alícuotas de una factura A que el formulario sabe cargar. */
const A_VAT_RATES = [0, 10.5, 21, 27];
const MAX_POINT_OF_SALE = 9999;

const onlyDigits = (value: string | null): string => (value ?? '').replace(/\D/g, '');
const normalizeText = (value: string | null): string => (value ?? '').trim().toLowerCase();

/** El único producto cuyo código o nombre coincide con lo leído; si hay varios o ninguno, undefined. */
function matchProduct(line: ReadLine, products: SaleProductItem[]): SaleProductItem | undefined {
  const code = normalizeText(line.code);
  const name = normalizeText(line.description);
  const matches = products.filter(
    (product) =>
      (code !== '' && (normalizeText(product.code) === code || normalizeText(product.name) === code)) ||
      (name !== '' && (normalizeText(product.code) === name || normalizeText(product.name) === name))
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function lineVatRate(line: ReadLine, letter: string, product: SaleProductItem | undefined): string {
  if (letter === 'C') return '0';
  if (letter === 'B') return String(product?.vatRate ?? 21);
  return line.vatRate !== null && A_VAT_RATES.includes(line.vatRate) ? String(line.vatRate) : '';
}

interface MappedLine {
  form: InvoiceFormData['lines'][number];
  needsReview: boolean;
}

interface LinePrice {
  unitPrice: number | null;
  /** Bonificación de la línea, en importe: lo que falta de cantidad × precio al subtotal impreso. */
  discountAmount: number | null;
  /** Cantidad × precio no da el subtotal impreso. */
  disagrees: boolean;
}

/**
 * Precio y bonificación de la línea. El subtotal impreso ya tiene la bonificación descontada: si
 * cantidad × precio da más, la diferencia es la bonificación; si da menos, vale el subtotal y el
 * precio sale de dividirlo. Se tolera el redondeo a centavos del precio unitario.
 */
function linePrice(line: ReadLine, quantity: number | null): LinePrice {
  const { unitPrice, subtotal } = line;
  if (unitPrice === null || subtotal === null || quantity === null) {
    const derived = subtotal !== null && quantity !== null ? subtotal / quantity : null;
    return { unitPrice: unitPrice ?? derived, discountAmount: null, disagrees: false };
  }
  const difference = roundTo(quantity * unitPrice - subtotal, 4);
  if (Math.abs(difference) <= Math.max(0.01, roundTo(quantity * 0.005, 4))) {
    return { unitPrice, discountAmount: null, disagrees: false };
  }
  return difference > 0
    ? { unitPrice, discountAmount: roundTo(difference, 2), disagrees: true }
    : { unitPrice: subtotal / quantity, discountAmount: null, disagrees: true };
}

function mapLine(line: ReadLine, letter: string, products: SaleProductItem[]): MappedLine {
  const product = matchProduct(line, products);
  const quantity = line.quantity !== null && line.quantity > 0 ? roundTo(line.quantity, 3) : null;
  const { unitPrice, discountAmount, disagrees } = linePrice(line, quantity);
  const vatRate = lineVatRate(line, letter, product);
  return {
    form: {
      productId: product?.id ?? '',
      description: line.description,
      quantity: quantity === null ? '' : String(quantity),
      unitPrice: unitPrice === null ? '' : String(roundTo(unitPrice, 2)),
      vatRate,
      ...(discountAmount !== null && { discountAmount: String(discountAmount) }),
    },
    needsReview:
      line.doubtful ||
      disagrees ||
      !product ||
      quantity === null ||
      quantity !== line.quantity ||
      unitPrice === null ||
      vatRate === '' ||
      // En una B el IVA viene incluido y no se lee: se propone el del producto.
      letter === 'B',
  };
}

function customerCondition(
  recipient: ReadInvoice['recipient'],
  letter: string
): CustomerTaxCondition | null {
  const read = recipient.taxCondition;
  if (read === 'NO_RESPONSABLE') return null;
  if (read !== null) return read;
  return letter === 'A' ? 'RESPONSABLE_INSCRIPTO' : null;
}

function describePerceptions(perceptions: ReadInvoice['perceptions']): string {
  return perceptions
    .map(({ type, rate }) => (rate === null ? type : `${type} ${String(rate).replace('.', ',')} %`))
    .join(', ');
}

function findBlockers(reading: ReadInvoice): string[] {
  const blockers: string[] = [];
  if (reading.voucherType === 'RECIBO') blockers.push('Es un recibo, no una factura');
  if (reading.letter === 'M' || reading.letter === 'E') {
    blockers.push(`Es una factura ${reading.letter}: todavía no se puede cargar desde archivo`);
  }
  if (reading.currency === 'OTHER') {
    blockers.push('La factura está en una moneda que no se puede cargar (solo pesos o dólares)');
  }
  const withAmount = reading.perceptions.filter((item) => (item.amount ?? 0) !== 0);
  if (withAmount.length > 0) {
    blockers.push(
      `Trae percepciones (${describePerceptions(withAmount)}): el formulario de venta todavía no las admite`
    );
  }
  if (reading.lines.some((item) => item.lineType !== 'TAXED')) {
    blockers.push('Trae importes no gravados o exentos: el formulario de venta todavía no los admite');
  }
  return blockers;
}

function detectWrongCompany(reading: ReadInvoice, companyTaxId: string): SaleReadingResult['wrongCompany'] {
  if (!companyTaxId) return null;
  if (reading.recipient.taxId === companyTaxId) return 'RECEIVED_BY_US';
  const issuer = reading.issuer.taxId;
  return issuer !== null && issuer !== companyTaxId ? 'OTHER_ISSUER' : null;
}

/** Punto de venta activo con el número leído; `missing` es ese número si no existe o no es válido. */
function findPointOfSale(read: string | null, pointsOfSale: SaleReadingContext['pointsOfSale']) {
  const number = read === null ? null : Number(read);
  const found =
    number !== null && number >= 1 && number <= MAX_POINT_OF_SALE
      ? pointsOfSale.find((item) => item.number === number)
      : undefined;
  return { found, missing: read !== null && !found ? read : null };
}

/** Pasa la factura de venta leída a valores del formulario, con lo que el usuario tiene que revisar. */
export function saleFormFromReading(read: ReadInvoice, ctx: SaleReadingContext): SaleReadingResult {
  const reading = withPositiveCreditNote(read);
  const review = new Set<ReviewField>(reading.doubtful);
  const notices: string[] = [];

  const voucherType =
    reading.voucherType && reading.voucherType in VOUCHER_TYPE_LABELS ? reading.voucherType : undefined;
  const letter = voucherType?.slice(-1) ?? '';
  const issueDate = parseImportedDate(reading.issueDate) ?? undefined;
  const wrongCompany = detectWrongCompany(reading, onlyDigits(ctx.companyTaxId));

  const recipientTaxId = reading.recipient.taxId;
  const customer = recipientTaxId
    ? ctx.customers.find((item) => onlyDigits(item.taxId) === recipientTaxId)
    : undefined;
  const hasCustomerData = recipientTaxId !== null || !!reading.recipient.name;
  const newCustomer: NewCustomerData | null =
    !customer && hasCustomerData && wrongCompany !== 'RECEIVED_BY_US'
      ? {
          name: reading.recipient.name ?? '',
          taxId: recipientTaxId ?? '',
          taxCondition: customerCondition(reading.recipient, letter),
        }
      : null;

  const { found: pointOfSale, missing: missingPointOfSale } = findPointOfSale(
    reading.pointOfSale,
    ctx.pointsOfSale
  );
  const number = reading.number?.replace(/^0+/, '') ?? '';
  const cae = reading.cae ?? '';
  const caeExpiryDate = cae ? (parseImportedDate(reading.caeExpiryDate) ?? undefined) : undefined;

  if (!customer) review.add('customer');
  if (!voucherType) review.add('voucherType');
  if (!pointOfSale || !number) review.add('number');
  if (!issueDate) review.add('issueDate');
  if (reading.total === null) review.add('total');
  if (reading.currency === null) review.add('currency');
  // Sin CAE en un punto de venta electrónico, o con CAE pero sin su vencimiento.
  if ((!cae && pointOfSale?.afipEnabled) || (cae && !caeExpiryDate)) review.add('cae');
  if (reading.currency === 'USD' && !(reading.exchangeRate !== null && reading.exchangeRate > 0)) {
    review.add('currency');
  }

  if (reading !== read) {
    notices.push('La nota de crédito trae los importes en negativo: los cargamos en positivo.');
  }

  // El formulario no acepta importes negativos: los descuentos van sumados como descuento general.
  const isDiscount = (line: ReadLine) => (readAmount(line) ?? 0) < 0;
  const discountTotal = reading.lines
    .filter(isDiscount)
    .reduce((acc, line) => acc + -(readAmount(line) ?? 0), 0);
  const currency = reading.currency === 'USD' ? 'USD' : 'ARS';
  if (discountTotal > 0) {
    notices.push(
      `Se cargó un descuento de ${formatCurrency(roundTo(discountTotal, 2), currency)} como descuento general: revisalo`
    );
  }

  const mapped = reading.lines
    .filter((line) => !isDiscount(line))
    .map((line) => mapLine(line, letter, ctx.products));
  if (mapped.length === 0) notices.push('No pudimos leer las líneas de la factura. Cargalas a mano.');

  return {
    values: {
      customerId: customer?.id ?? '',
      pointOfSaleId: pointOfSale?.id ?? '',
      voucherType,
      issueDate,
      dueDate: parseImportedDate(reading.dueDate) ?? undefined,
      currency,
      exchangeRate: reading.currency === 'USD' ? String(reading.exchangeRate ?? '') : undefined,
      globalDiscountAmount: discountTotal > 0 ? String(roundTo(discountTotal, 2)) : undefined,
      lines: mapped.map((item) => item.form),
    },
    issued: {
      number,
      cae,
      caeExpiryDate,
    },
    review: [...review],
    lineReview: mapped.flatMap((item, index) => (item.needsReview ? [index] : [])),
    blockers: findBlockers(reading),
    notices,
    newCustomer,
    missingPointOfSale,
    wrongCompany,
    printedTotal: reading.total === null ? null : Math.abs(reading.total),
  };
}
