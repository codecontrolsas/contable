import type { InvoiceLineType, SupplierTaxCondition } from '@/generated/prisma/enums';
// Corre en el navegador: de document-ai solo se importan tipos, y no desde su index.
import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';
import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';
import { formatCurrency } from '@/shared/utils/formatters';
import { parseImportedDate } from '@/shared/utils/import-dates';
import { matchIibbJurisdiction } from '@/modules/commercial/shared/iibb-jurisdictions';
import type { ProductSelectItem, SupplierSelectItem } from '../list/actions.server';
import {
  VOUCHER_TYPE_LABELS,
  type PurchaseInvoiceFormInput,
  type PurchaseInvoiceLineInput,
  type PurchaseInvoicePerceptionInput,
} from './validators';

export interface PurchaseReadingResult {
  values: Partial<PurchaseInvoiceFormInput>;
  /** Datos de la cabecera para revisar: los dudosos y los obligatorios vacíos. */
  review: ReviewField[];
  /** Índices de `values.lines` para revisar. */
  lineReview: number[];
  /** Avisos para mostrar arriba del formulario. */
  notices: string[];
  newSupplier: {
    businessName: string;
    taxId: string;
    taxCondition: SupplierTaxCondition;
  } | null;
  wrongCompany: 'ISSUED_BY_US' | 'OTHER_RECIPIENT' | null;
  needsExchangeRate: boolean;
}

interface ReadingContext {
  companyTaxId: string | null;
  suppliers: SupplierSelectItem[];
  products: ProductSelectItem[];
  /** Tipo de cambio cargado por el usuario; prevalece sobre el leído. */
  exchangeRate?: number;
}

type ReadLine = ReadInvoice['lines'][number];

/** Línea en armado. `cents` es el importe en centavos de peso, o null si no se leyó. */
interface DraftLine {
  productId?: string;
  description: string;
  quantity: number;
  cents: number | null;
  vatRate: string;
  lineType: InvoiceLineType;
  /** Marcada como dudosa en la lectura. */
  doubtful: boolean;
  /** Dudosa, o con datos que faltan o no cierran. */
  needsReview: boolean;
}

/** Alícuotas que ofrece el formulario. */
const VAT_RATES = [0, 2.5, 5, 10.5, 21, 27];

/** Redondea sin arrastrar errores de coma flotante. */
function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(Number((value * factor).toPrecision(12))) / factor;
}

const toCents = (value: number): number => Math.round(roundTo(value, 2) * 100);
const centsToText = (cents: number): string => String(cents / 100);
const onlyDigits = (value: string | null): string => (value ?? '').replace(/\D/g, '');
const normalizeText = (value: string | null): string => (value ?? '').trim().toLowerCase();

/** Pesos por unidad de la moneda de la factura; null si hace falta y no se conoce. */
function pesosPerUnit(reading: ReadInvoice, userRate?: number): number | null {
  if (reading.currency === null || reading.currency === 'ARS') return 1;
  const rate = userRate ?? reading.exchangeRate;
  return rate !== null && rate > 0 ? rate : null;
}

function exchangeRateNote(currency: ReadInvoice['currency'], rate: number): string {
  const name = currency === 'USD' ? 'USD' : 'moneda extranjera';
  const formatted = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 6 }).format(rate);
  return `Factura en ${name}, tipo de cambio ${formatted}`;
}

/**
 * El único producto cuyo código, código del proveedor o nombre coincide; si hay varios, ninguno.
 * `onlyByOwnCode`: el código impreso es del proveedor, así que coincidir solo con el nuestro
 * puede ser casualidad.
 */
function matchProduct(
  line: ReadLine,
  products: ProductSelectItem[],
  supplierId: string | undefined
): { productId?: string; onlyByOwnCode: boolean } {
  const code = normalizeText(line.code);
  const name = normalizeText(line.description);
  const matchesOwnCode = (product: ProductSelectItem) =>
    code !== '' && normalizeText(product.code) === code;
  // Cada proveedor tiene sus propios códigos: los de otro no identifican el producto.
  const matchesSupplierCodeOrName = (product: ProductSelectItem) =>
    (code !== '' &&
      product.productSuppliers.some(
        (item) => item.supplierId === supplierId && normalizeText(item.supplierCode) === code
      )) ||
    (name !== '' && normalizeText(product.name) === name);

  const matches = products.filter(
    (product) => matchesOwnCode(product) || matchesSupplierCodeOrName(product)
  );
  if (matches.length !== 1) return { onlyByOwnCode: false };
  return { productId: matches[0].id, onlyByOwnCode: !matchesSupplierCodeOrName(matches[0]) };
}

/** Alícuota como la ofrece el formulario; vacía si falta o no existe, para que la elija el usuario. */
function lineVatRate(line: ReadLine, vatIncluded: boolean): string {
  if (vatIncluded || line.lineType !== 'TAXED') return '0';
  return line.vatRate !== null && VAT_RATES.includes(line.vatRate) ? String(line.vatRate) : '';
}

/** Cantidad × precio no da el importe impreso: más de 1% y de un centavo de diferencia. */
function amountsDisagree({ quantity, unitPrice, subtotal }: ReadLine): boolean {
  if (quantity === null || unitPrice === null || subtotal === null) return false;
  const difference = roundTo(Math.abs(quantity * unitPrice - subtotal), 4);
  return difference > 0.01 && difference > roundTo(Math.abs(subtotal) * 0.01, 4);
}

/** Importe de la línea: el subtotal, o precio × cantidad; null si no se leyó. */
function readAmount(line: ReadLine): number | null {
  return line.subtotal ?? (line.unitPrice === null ? null : line.unitPrice * (line.quantity ?? 1));
}

const absolute = (value: number | null): number | null => (value === null ? null : Math.abs(value));

/**
 * Hay notas de crédito que imprimen todos los importes en negativo: se cargan en positivo, porque el
 * tipo de comprobante ya dice que restan. Si solo algunas líneas son negativas, son descuentos y se
 * reparten como en una factura. Devuelve la misma lectura si no hay nada que dar vuelta.
 */
function withPositiveCreditNote(reading: ReadInvoice): ReadInvoice {
  if (!reading.voucherType?.startsWith('NOTA_CREDITO_')) return reading;
  const amounts = reading.lines.map(readAmount).filter((amount) => amount !== null);
  if (!amounts.some((amount) => amount < 0) || amounts.some((amount) => amount > 0)) return reading;
  return {
    ...reading,
    lines: reading.lines.map((line) => ({
      ...line,
      quantity: absolute(line.quantity),
      unitPrice: absolute(line.unitPrice),
      subtotal: absolute(line.subtotal),
    })),
    perceptions: reading.perceptions.map((item) => ({
      ...item,
      baseAmount: absolute(item.baseAmount),
      amount: absolute(item.amount),
    })),
    total: absolute(reading.total),
  };
}

function draftLine(line: ReadLine, rate: number, vatIncluded: boolean): DraftLine {
  const rounded = roundTo(line.quantity ?? 0, 3);
  const quantity = rounded > 0 ? rounded : null;
  const amount = readAmount(line);
  const vatRate = lineVatRate(line, vatIncluded);
  return {
    description: line.description,
    quantity: quantity ?? 1,
    cents: amount === null ? null : toCents(amount * rate),
    vatRate,
    lineType: line.lineType,
    doubtful: line.doubtful,
    needsReview:
      line.doubtful ||
      amount === null ||
      vatRate === '' ||
      quantity === null ||
      quantity !== line.quantity ||
      amountsDisagree(line) ||
      // Exenta o no gravada, pero con alícuota: alguno de los dos datos está mal leído.
      (!vatIncluded && line.lineType !== 'TAXED' && (line.vatRate ?? 0) > 0),
  };
}

/**
 * Reparte un descuento en proporción entre las líneas que cumplen `absorbs`; null si no lo cubren.
 * Si el descuento es dudoso, también lo es el importe de cada línea que recibió una parte.
 * Que le falte cantidad, precio o alícuota es normal en un descuento, y no cuenta.
 */
function absorbDiscount(
  lines: DraftLine[],
  discount: { cents: number; doubtful: boolean },
  absorbs: (line: DraftLine) => boolean
): DraftLine[] | null {
  const availableCents = (line: DraftLine) => (absorbs(line) ? (line.cents ?? 0) : 0);
  const base = lines.reduce((acc, line) => acc + availableCents(line), 0);
  if (base === 0 || discount.cents > base) return null;

  // Se redondea el acumulado, no cada parte: así la suma da exacto el descuento.
  let accumulated = 0;
  const discountUpTo = (cents: number) => Math.round((discount.cents * cents) / base);
  return lines.map((line) => {
    const cents = availableCents(line);
    if (cents === 0) return line;
    const share = discountUpTo(accumulated + cents) - discountUpTo(accumulated);
    accumulated += cents;
    return {
      ...line,
      cents: cents - share,
      needsReview: line.needsReview || (discount.doubtful && share > 0),
    };
  });
}

/**
 * El formulario no acepta importes negativos: los descuentos bajan el importe de las líneas
 * gravadas, o de todas si el comprobante no discrimina IVA (letras B y C).
 */
function applyDiscounts(drafts: DraftLine[], vatIncluded: boolean, notices: string[]): DraftLine[] {
  const isDiscount = (line: DraftLine) => line.cents !== null && line.cents < 0;
  const discounts = drafts.filter(isDiscount);
  const lines = drafts.filter((line) => !isDiscount(line));
  if (discounts.length === 0) return lines;

  const discountCents = -discounts.reduce((acc, line) => acc + (line.cents ?? 0), 0);
  const names = discounts.map((line) => line.description || 'Descuento').join(', ');
  const label = `"${names}" (${formatCurrency(discountCents / 100)})`;
  const target = vatIncluded ? 'líneas' : 'líneas gravadas';
  const discounted = absorbDiscount(
    lines,
    { cents: discountCents, doubtful: discounts.some((line) => line.doubtful) },
    (line) => vatIncluded || line.lineType === 'TAXED'
  );
  notices.push(
    discounted
      ? `Repartimos el descuento ${label} entre las ${target}.`
      : `No cargamos el descuento ${label}: no hay ${target} que lo cubran. Restalo a mano.`
  );
  return discounted ?? lines;
}

function toFormLine(line: DraftLine): PurchaseInvoiceLineInput {
  return {
    productId: line.productId,
    description: line.description,
    quantity: String(line.quantity),
    unitCost: String(roundTo((line.cents ?? 0) / 100 / line.quantity, 2)),
    vatRate: line.vatRate,
    lineType: line.lineType,
    printedSubtotal: line.cents === null ? undefined : centsToText(line.cents),
  };
}

/** La de IIBB con el nombre de la lista si coincide con una; si no, la leída. IVA no lleva. */
function perceptionJurisdiction({ type, jurisdiction }: ReadInvoice['perceptions'][number]): string | undefined {
  if (type === 'IVA' || jurisdiction === null) return undefined;
  return (type === 'IIBB' && matchIibbJurisdiction(jurisdiction)) || jurisdiction;
}

/** Separa las percepciones del formulario de los otros tributos, que van como líneas no gravadas. */
function mapPerceptions(
  read: ReadInvoice['perceptions'],
  rate: number,
  doubtful: boolean,
  notices: string[]
): { perceptions: PurchaseInvoicePerceptionInput[]; taxLines: DraftLine[]; incomplete: boolean } {
  const perceptions: PurchaseInvoicePerceptionInput[] = [];
  const taxLines: DraftLine[] = [];
  let incomplete = false;

  for (const item of read) {
    const name = item.description || 'Otros tributos';
    const cents = item.amount === null ? null : toCents(item.amount * rate);
    const hasRateAndBase = (item.rate ?? 0) > 0 && (item.baseAmount ?? 0) > 0;
    if (cents === 0 && !hasRateAndBase) continue; // figura en cero: no suma nada
    if (cents === null || cents <= 0) {
      incomplete = true;
      notices.push(`No cargamos "${name}": su importe falta o no es válido. Cargalo a mano.`);
      continue;
    }
    if (item.type === 'OTHER') {
      taxLines.push({
        description: name,
        quantity: 1,
        cents,
        vatRate: '0',
        lineType: 'NON_TAXED',
        doubtful,
        needsReview: doubtful,
      });
      notices.push(`Cargamos "${name}" (${formatCurrency(cents / 100)}) como línea no gravada.`);
      continue;
    }
    const baseCents = item.baseAmount === null ? -1 : toCents(item.baseAmount * rate);
    if (item.rate === null || baseCents < 0) incomplete = true;
    perceptions.push({
      type: item.type,
      jurisdiction: perceptionJurisdiction(item),
      rate: String(roundTo(item.rate ?? 0, 3)),
      baseAmount: centsToText(Math.max(0, baseCents)),
      amount: centsToText(cents),
    });
  }
  return { perceptions, taxLines, incomplete };
}

function detectWrongCompany(
  reading: ReadInvoice,
  companyTaxId: string
): PurchaseReadingResult['wrongCompany'] {
  if (!companyTaxId) return null;
  if (reading.issuer.taxId === companyTaxId) return 'ISSUED_BY_US';
  const recipient = reading.recipient.taxId;
  return recipient !== null && recipient !== companyTaxId ? 'OTHER_RECIPIENT' : null;
}

/** Pasa la factura leída a valores del formulario, con lo que el usuario tiene que revisar. */
export function purchaseFormFromReading(
  read: ReadInvoice,
  ctx: ReadingContext
): PurchaseReadingResult {
  const reading = withPositiveCreditNote(read);
  const { issuer } = reading;
  const review = new Set<ReviewField>(reading.doubtful);
  const notices: string[] = [];

  const supplier = issuer.taxId
    ? ctx.suppliers.find((item) => onlyDigits(item.taxId) === issuer.taxId)
    : undefined;
  const voucherType =
    reading.voucherType && reading.voucherType in VOUCHER_TYPE_LABELS
      ? reading.voucherType
      : undefined;
  const issueDate = parseImportedDate(reading.issueDate) ?? undefined;
  const wrongCompany = detectWrongCompany(reading, onlyDigits(ctx.companyTaxId));

  if (!supplier) review.add('supplier');
  if (!voucherType) review.add('voucherType');
  if (!reading.pointOfSale || !reading.number) review.add('number');
  if (!issueDate) review.add('issueDate');
  if (reading.total === null || reading.total < 0) review.add('total');
  if (reading.currency === null) review.add('currency');

  // Lo que no se leyó va como undefined, para que no quede el valor inicial del formulario.
  const header: Partial<PurchaseInvoiceFormInput> = {
    supplierId: supplier?.id,
    voucherType,
    pointOfSale: reading.pointOfSale ?? undefined,
    number: reading.number ?? undefined,
    issueDate,
    dueDate: parseImportedDate(reading.dueDate) ?? undefined,
    cae: reading.cae ?? undefined,
  };
  const result = {
    // Si el emisor es la propia empresa, no se propone darla de alta como proveedor.
    newSupplier:
      issuer.taxId && !supplier && wrongCompany !== 'ISSUED_BY_US'
        ? {
            businessName: issuer.name ?? '',
            taxId: issuer.taxId,
            taxCondition:
              issuer.taxCondition ??
              (voucherType?.endsWith('_C') ? 'MONOTRIBUTISTA' : 'RESPONSABLE_INSCRIPTO'),
          }
        : null,
    wrongCompany,
  } satisfies Partial<PurchaseReadingResult>;

  const rate = pesosPerUnit(reading, ctx.exchangeRate);
  if (rate === null) {
    // Sin importes: nadie puede guardar moneda extranjera como si fueran pesos.
    return {
      ...result,
      values: header,
      review: [...review],
      lineReview: [],
      notices,
      needsExchangeRate: true,
    };
  }

  const vatIncluded = /_[BC]$/.test(voucherType ?? '');
  if (reading !== read) {
    notices.push('La nota de crédito trae los importes en negativo: los cargamos en positivo.');
  }
  const drafts = reading.lines.map((line) => {
    const draft = draftLine(line, rate, vatIncluded);
    const { productId, onlyByOwnCode } = matchProduct(line, ctx.products, supplier?.id);
    return { ...draft, productId, needsReview: draft.needsReview || onlyByOwnCode };
  });
  if (drafts.length === 0)
    notices.push('No pudimos leer las líneas de la factura. Cargalas a mano.');
  const invoiceLines = applyDiscounts(drafts, vatIncluded, notices);
  invoiceLines.forEach((line, index) => {
    if (line.cents === null) {
      notices.push(`No pudimos leer el importe de la línea ${index + 1}. Completalo a mano.`);
    }
  });

  const { perceptions, taxLines, incomplete } = mapPerceptions(
    reading.perceptions,
    rate,
    reading.doubtful.includes('perceptions'),
    notices
  );
  if (incomplete) review.add('perceptions');
  const lines = [...invoiceLines, ...taxLines];
  const isForeign = reading.currency === 'USD' || reading.currency === 'OTHER';

  return {
    ...result,
    values: {
      ...header,
      notes: isForeign ? exchangeRateNote(reading.currency, rate) : undefined,
      lines: lines.map(toFormLine),
      perceptions,
      printedTotal:
        reading.total === null || reading.total < 0
          ? undefined
          : centsToText(toCents(reading.total * rate)),
    },
    review: [...review],
    lineReview: lines.flatMap((line, index) => (line.needsReview ? [index] : [])),
    notices,
    needsExchangeRate: false,
  };
}
