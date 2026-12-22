import type { InvoiceLineType, SupplierTaxCondition } from '@/generated/prisma/enums';
import { VoucherType } from '@/generated/prisma/enums';
import moment from 'moment';
import type { RawInvoice, ReviewField } from './invoice-schema';

/** Factura leída: `null` = no se leyó o no es válido. Las fechas van en YYYY-MM-DD. */
export interface ReadInvoice {
  voucherType: VoucherType | null;
  /**
   * Letra del recuadro central. Hace falta aparte del tipo: una M o una E no tienen tipo de
   * comprobante y quedan con `voucherType` en null. Opcional en lecturas armadas a mano.
   */
  letter?: 'A' | 'B' | 'C' | 'M' | 'E' | null;
  pointOfSale: string | null;
  number: string | null;
  issueDate: string | null;
  dueDate: string | null;
  caeExpiryDate: string | null;
  cae: string | null;
  currency: 'ARS' | 'USD' | 'OTHER' | null;
  exchangeRate: number | null;
  issuer: {
    name: string | null;
    taxId: string | null;
    taxCondition: SupplierTaxCondition | null;
  };
  recipient: {
    name: string | null;
    taxId: string | null;
    taxCondition: SupplierTaxCondition | null;
  };
  lines: {
    code: string | null;
    description: string;
    quantity: number | null;
    unitPrice: number | null;
    subtotal: number | null;
    vatRate: number | null;
    lineType: InvoiceLineType;
    doubtful: boolean;
  }[];
  perceptions: {
    type: 'IVA' | 'IIBB' | 'MUNICIPAL' | 'OTHER';
    description: string;
    jurisdiction: string | null;
    rate: number | null;
    baseAmount: number | null;
    amount: number | null;
  }[];
  total: number | null;
  doubtful: ReviewField[];
}

const DATE_FORMATS = [
  'DD/MM/YYYY',
  'D/M/YYYY',
  'D/MM/YYYY',
  'DD/M/YYYY',
  'DD-MM-YYYY',
  'DD/MM/YY',
  'YYYY-MM-DD',
];
const MIN_DATE = '2000-01-01';
const MAX_YEARS_AHEAD = 5;
const CUIT_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const VOUCHER_PREFIXES = {
  INVOICE: 'FACTURA',
  CREDIT_NOTE: 'NOTA_CREDITO',
  DEBIT_NOTE: 'NOTA_DEBITO',
} as const;

/** '1', '234', '567' es un número agrupado de a miles; '1234', '567' o '0', '500' no. */
function isThousandsGrouping(groups: string[], separators: string[]): boolean {
  return (
    groups.length > 1 &&
    /^[1-9]\d{0,2}$/.test(groups[0]) &&
    groups.slice(1).every((group) => group.length === 3) &&
    separators.every((separator) => separator === separators[0])
  );
}

/** Quita moneda y signo. `null` si el signo no es claro ('100-' puede ser un guion suelto). */
function splitSign(raw: string): { digits: string; negative: boolean } | null {
  // La moneda puede venir repetida al principio o al final: "ARS $ 1.234,56", "1.234,56 $ ARS".
  const text = raw
    .replace(/\s/g, ' ')
    .trim()
    .replace(/^([-−–(]?) *(?:(?:u\$s|us\$|usd|ars|\$) *)+/i, '$1')
    .replace(/(?: *(?:u\$s|us\$|usd|ars|\$))+(\)?)$/i, '$1')
    .replace(/[−–]/g, '-')
    .replace(/[.,] *-$/, ''); // "100.-": el guion reemplaza a los centavos
  const negative = /^- *(.+)$|^(.+[.,]\d{1,2}) *-$|^\( *(.+?) *\)$/.exec(text);
  const digits = negative ? (negative[1] ?? negative[2] ?? negative[3]) : text;
  return /^\d+([., ]\d+)*$/.test(digits) ? { digits, negative: negative !== null } : null;
}

function withSign(value: number, negative: boolean): number {
  return negative && value !== 0 ? -value : value;
}

function parseUnsignedAmount(text: string): number | null {
  const groups = text.split(/[., ]/);
  const separators = text.match(/[., ]/g) ?? [];
  if (separators.length === 0) return Number(text);

  if (isThousandsGrouping(groups, separators)) {
    // '1,234' puede ser 1234 o 1,234 (tres decimales): no se adivina.
    return separators.length === 1 && separators[0] === ',' ? null : Number(groups.join(''));
  }
  const integer = groups.slice(0, -1);
  const thousands = separators.slice(0, -1);
  const decimal = separators[separators.length - 1];
  if (decimal === ' ' || thousands.includes(decimal)) return null;
  if (integer.length > 1 && !isThousandsGrouping(integer, thousands)) return null;
  return Number(`${integer.join('')}.${groups[groups.length - 1]}`);
}

/**
 * Importe impreso a número, con punto o coma decimal. Negativo con signo adelante, entre paréntesis
 * o con signo atrás si tiene decimales. `null` si está vacío, no es un importe o es ambiguo ('1,234').
 */
export function parseAmount(raw: string): number | null {
  const parts = splitSign(raw);
  const value = parts && parseUnsignedAmount(parts.digits);
  return parts === null || value === null ? null : withSign(value, parts.negative);
}

/** Las dos lecturas de '1.000' o '1,000' (mil, o uno con tres decimales); `null` si no es el caso. */
function ambiguousReadings(raw: string): number[] | null {
  const parts = splitSign(raw);
  if (!parts || !/^[1-9]\d{0,2}[.,]\d{3}$/.test(parts.digits)) return null;
  return [parts.digits.replace(/[.,]/, ''), parts.digits.replace(',', '.')].map((digits) =>
    withSign(Number(digits), parts.negative)
  );
}

/**
 * Cantidad o precio de una línea. Si la escritura es ambigua, vale solo la lectura que confirma
 * subtotal ÷ el otro factor (1% de tolerancia); sin confirmación, o si el otro factor también es
 * ambiguo, es `null`: un valor mil veces mayor pasaría inadvertido.
 */
function parseFactor(raw: string, rawOther: string, rawSubtotal: string): number | null {
  const readings = ambiguousReadings(raw);
  if (!readings) return parseAmount(raw);
  if (ambiguousReadings(rawOther)) return null;

  const other = parseAmount(rawOther);
  const subtotal = parseAmount(rawSubtotal);
  if (!other || !subtotal) return null;
  const expected = Math.abs(subtotal / other);
  return readings.find((value) => Math.abs(Math.abs(value) - expected) <= expected * 0.01) ?? null;
}

/** Alícuota en porcentaje. Nunca lleva separador de miles: '3,000' y '3.000' son 3. */
function parseRate(raw: string): number | null {
  const text = raw.replace(/[%\s]/g, '');
  if (!/^\d+([.,]\d+)?$/.test(text)) return null;
  const rate = Number(text.replace(',', '.'));
  return rate <= 100 ? rate : null;
}

/** CUIT en 11 dígitos, sin guiones; `null` si el dígito verificador no coincide. */
export function normalizeCuit(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (!/^[1-9]\d{10}$/.test(digits)) return null;
  const sum = CUIT_WEIGHTS.reduce((acc, weight, i) => acc + weight * Number(digits[i]), 0);
  const checkDigit = (11 - (sum % 11)) % 11; // 10 no existe como dígito: nunca coincide
  return checkDigit === Number(digits[10]) ? digits : null;
}

/** Un DNI (7 u 8 dígitos) no es un CUIT: se descarta sin dudar. */
function isDni(raw: string): boolean {
  return /^\d{7,8}$/.test(raw.replace(/\D/g, ''));
}

/** Completa con ceros a la izquierda: ('00003', 4, 5) → '0003'. */
function padDigits(raw: string, minLength: number, maxLength: number): string | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const digits = text.replace(/^0+/, '');
  return digits && digits.length <= maxLength ? digits.padStart(minLength, '0') : null;
}

/** YYYY-MM-DD; `null` si no existe en el calendario o el año no es creíble para una factura. */
function normalizeDate(raw: string): string | null {
  const date = moment(raw.trim(), DATE_FORMATS, true);
  if (!date.isValid()) return null;
  const latest = moment().add(MAX_YEARS_AHEAD, 'years');
  return date.isBetween(MIN_DATE, latest, 'day', '[]') ? date.format('YYYY-MM-DD') : null;
}

function normalizeCae(raw: string): string | null {
  const digits = raw.replace(/\s/g, '');
  return /^\d{14}$/.test(digits) ? digits : null;
}

function normalizeVoucherType({ documentKind, letter }: RawInvoice): VoucherType | null {
  if (documentKind === 'OTHER') return null;
  if (documentKind === 'RECEIPT') return VoucherType.RECIBO;
  const candidate = `${VOUCHER_PREFIXES[documentKind]}_${letter}`;
  return Object.values(VoucherType).find((type) => type === candidate) ?? null;
}

function textOrNull(raw: string): string | null {
  return raw.trim() || null;
}

/** Había algo escrito, pero no es un valor válido. */
function wasDiscarded(raw: string, value: unknown): boolean {
  return value === null && raw.trim() !== '';
}

function normalizeLine(raw: RawInvoice['lines'][number]): ReadInvoice['lines'][number] {
  const description = raw.description.trim();
  const quantity = parseFactor(raw.quantity, raw.unitPrice, raw.subtotal);
  // Con una cantidad ambigua no hay con qué confirmar el precio: queda la regla de parseAmount.
  const unitPrice = ambiguousReadings(raw.quantity)
    ? parseAmount(raw.unitPrice)
    : parseFactor(raw.unitPrice, raw.quantity, raw.subtotal);
  const subtotal = parseAmount(raw.subtotal);
  const vatRate = parseRate(raw.vatRate);
  return {
    code: textOrNull(raw.code),
    description,
    quantity,
    unitPrice,
    subtotal,
    vatRate,
    lineType: raw.lineType,
    doubtful:
      raw.doubtful ||
      description === '' ||
      wasDiscarded(raw.quantity, quantity) ||
      wasDiscarded(raw.unitPrice, unitPrice) ||
      wasDiscarded(raw.subtotal, subtotal) ||
      wasDiscarded(raw.vatRate, vatRate),
  };
}

function isEmptyLine(line: RawInvoice['lines'][number]): boolean {
  return [line.code, line.description, line.quantity, line.unitPrice, line.subtotal].every(
    (text) => text.trim() === ''
  );
}

/**
 * Pasa la lectura del modelo a datos validados. Lo que no se leyó queda en `null`; lo que se leyó
 * pero no es válido (fecha inexistente, CUIT del emisor o del receptor mal, importe ambiguo) también,
 * y se marca en `doubtful`. Excepción: un DNI del receptor queda en `null` sin marcar.
 */
export function normalizeInvoice(raw: RawInvoice): ReadInvoice {
  const doubtful = new Set<ReviewField>(raw.doubtful);
  const read = <T>(field: ReviewField, text: string, normalize: (text: string) => T | null) => {
    const value = normalize(text);
    if (wasDiscarded(text, value)) doubtful.add(field);
    return value;
  };

  const invoice: Omit<ReadInvoice, 'doubtful'> = {
    voucherType: normalizeVoucherType(raw),
    letter: raw.letter === 'OTHER' ? null : raw.letter,
    pointOfSale: read('number', raw.pointOfSale, (text) => padDigits(text, 4, 5)),
    number: read('number', raw.number, (text) => padDigits(text, 8, 8)),
    issueDate: read('issueDate', raw.issueDate, normalizeDate),
    dueDate: read('dueDate', raw.dueDate, normalizeDate),
    caeExpiryDate: read('cae', raw.caeExpiryDate, normalizeDate),
    cae: read('cae', raw.cae, normalizeCae),
    currency: raw.currency === 'UNKNOWN' ? null : raw.currency,
    exchangeRate: read('currency', raw.exchangeRate, parseAmount),
    issuer: {
      name: textOrNull(raw.issuer.name),
      taxId: read('supplier', raw.issuer.taxId, normalizeCuit),
      taxCondition: raw.issuer.taxCondition === 'UNKNOWN' ? null : raw.issuer.taxCondition,
    },
    recipient: {
      name: textOrNull(raw.recipient.name),
      taxId: isDni(raw.recipient.taxId)
        ? null
        : read('customer', raw.recipient.taxId, normalizeCuit),
      taxCondition: raw.recipient.taxCondition === 'UNKNOWN' ? null : raw.recipient.taxCondition,
    },
    lines: raw.lines.filter((line) => !isEmptyLine(line)).map(normalizeLine),
    perceptions: raw.perceptions.map((perception) => ({
      type: perception.type,
      description: perception.description.trim(),
      jurisdiction: textOrNull(perception.jurisdiction),
      rate: read('perceptions', perception.rate, parseRate),
      baseAmount: read('perceptions', perception.baseAmount, parseAmount),
      amount: read('perceptions', perception.amount, parseAmount),
    })),
    total: read('total', raw.total, parseAmount),
  };
  return { ...invoice, doubtful: [...doubtful] };
}
