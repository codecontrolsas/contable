import type { InvoiceLineType, SupplierTaxCondition } from '@/generated/prisma/enums';
// Corre en el navegador: de document-ai solo se importan tipos, y no desde su index.
import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';
import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';
import { formatCurrency } from '@/shared/utils/formatters';
import { parseImportedDate } from '@/shared/utils/import-dates';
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

/** El único producto cuyo código, código del proveedor o nombre coincide; si hay varios, ninguno. */
function findProductId(
  line: ReadLine,
  products: ProductSelectItem[],
  supplierId: string | undefined
): string | undefined {
  const code = normalizeText(line.code);
  const name = normalizeText(line.description);
  const matches = products.filter((product) => {
    // Cada proveedor tiene sus propios códigos: los de otro no identifican el producto.
    const codes = product.productSuppliers
      .filter((item) => item.supplierId === supplierId)
      .map((item) => item.supplierCode);
    return (
      (code !== '' && [product.code, ...codes].some((item) => normalizeText(item) === code)) ||
      (name !== '' && normalizeText(product.name) === name)
    );
  });
  return matches.length === 1 ? matches[0].id : undefined;
}

/** Alícuota como la ofrece el formulario; vacía si falta o no existe, para que la elija el usuario. */
function lineVatRate(line: ReadLine, vatIncluded: boolean): string {
  if (vatIncluded || line.lineType !== 'TAXED') return '0';
  return line.vatRate !== null && VAT_RATES.includes(line.vatRate) ? String(line.vatRate) : '';
}

function draftLine(line: ReadLine, rate: number, vatIncluded: boolean): DraftLine {
  const rounded = roundTo(line.quantity ?? 0, 3);
  const quantity = rounded > 0 ? rounded : null;
  const amount =
    line.subtotal ?? (line.unitPrice === null ? null : line.unitPrice * (line.quantity ?? 1));
  const vatRate = lineVatRate(line, vatIncluded);
  return {
    description: line.description,
    quantity: quantity ?? 1,
    cents: amount === null ? null : toCents(amount * rate),
    vatRate,
    lineType: line.lineType,
    needsReview:
      line.doubtful ||
      amount === null ||
      vatRate === '' ||
      quantity === null ||
      quantity !== line.quantity,
  };
}

/** Reparte un descuento entre las líneas gravadas, en proporción; null si no alcanzan a absorberlo. */
function absorbDiscount(lines: DraftLine[], discountCents: number): DraftLine[] | null {
  const taxedCents = (line: DraftLine) => (line.lineType === 'TAXED' ? (line.cents ?? 0) : 0);
  const base = lines.reduce((acc, line) => acc + taxedCents(line), 0);
  if (base === 0 || discountCents > base) return null;

  // Se redondea el acumulado, no cada parte: así la suma da exacto el descuento.
  let accumulated = 0;
  const discountUpTo = (cents: number) => Math.round((discountCents * cents) / base);
  return lines.map((line) => {
    const cents = taxedCents(line);
    if (cents === 0) return line;
    const share = discountUpTo(accumulated + cents) - discountUpTo(accumulated);
    accumulated += cents;
    return { ...line, cents: cents - share };
  });
}

/** El formulario no acepta importes negativos: los descuentos bajan el importe de las otras líneas. */
function applyDiscounts(drafts: DraftLine[], notices: string[]): DraftLine[] {
  const isDiscount = (line: DraftLine) => line.cents !== null && line.cents < 0;
  const discounts = drafts.filter(isDiscount);
  const lines = drafts.filter((line) => !isDiscount(line));
  if (discounts.length === 0) return lines;

  const discountCents = -discounts.reduce((acc, line) => acc + (line.cents ?? 0), 0);
  const names = discounts.map((line) => line.description || 'Descuento').join(', ');
  const label = `"${names}" (${formatCurrency(discountCents / 100)})`;
  const discounted = absorbDiscount(lines, discountCents);
  notices.push(
    discounted
      ? `Repartimos el descuento ${label} entre las líneas gravadas.`
      : `No cargamos el descuento ${label}: no hay líneas gravadas que lo cubran. Restalo a mano.`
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

/** Separa las percepciones del formulario de los otros tributos, que van como líneas no gravadas. */
function mapPerceptions(
  read: ReadInvoice['perceptions'],
  rate: number,
  notices: string[]
): { perceptions: PurchaseInvoicePerceptionInput[]; taxLines: DraftLine[]; incomplete: boolean } {
  const perceptions: PurchaseInvoicePerceptionInput[] = [];
  const taxLines: DraftLine[] = [];
  let incomplete = false;

  for (const item of read) {
    const name = item.description || 'Otros tributos';
    const cents = item.amount === null ? null : toCents(item.amount * rate);
    if (cents === 0) continue; // figura en cero: no suma nada
    if (cents === null || cents < 0) {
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
        needsReview: false,
      });
      notices.push(`Cargamos "${name}" (${formatCurrency(cents / 100)}) como línea no gravada.`);
      continue;
    }
    const baseCents = item.baseAmount === null ? -1 : toCents(item.baseAmount * rate);
    if (item.rate === null || baseCents < 0) incomplete = true;
    perceptions.push({
      type: item.type,
      jurisdiction: item.type === 'IVA' ? undefined : (item.jurisdiction ?? undefined),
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
  reading: ReadInvoice,
  ctx: ReadingContext
): PurchaseReadingResult {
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
  const drafts = reading.lines.map((line) => ({
    ...draftLine(line, rate, vatIncluded),
    productId: findProductId(line, ctx.products, supplier?.id),
  }));
  if (drafts.length === 0)
    notices.push('No pudimos leer las líneas de la factura. Cargalas a mano.');
  const invoiceLines = applyDiscounts(drafts, notices);
  invoiceLines.forEach((line, index) => {
    if (line.cents === null) {
      notices.push(`No pudimos leer el importe de la línea ${index + 1}. Completalo a mano.`);
    }
  });

  const { perceptions, taxLines, incomplete } = mapPerceptions(reading.perceptions, rate, notices);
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
