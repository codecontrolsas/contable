import moment from 'moment';

import type {
  CustomerTaxCondition,
  PerceptionType,
  ProductType,
  VoucherType,
} from '@/generated/prisma/enums';
import { ARGENTINA_UTC_OFFSET_MINUTES, formatFiscalDate, toFiscalDate } from '@/shared/utils/fiscal-date';
import {
  ARCA_CF_IDENTIFICATION_THRESHOLD,
  ARCA_DATE_WINDOW_DAYS,
  ARCA_DOC_TYPE,
  ARCA_RECEPTOR_IVA_CONDITION,
  PERCEPTION_TO_ARCA_TRIBUTO,
  VAT_RATE_TO_ARCA_ID,
  VOUCHER_TYPE_TO_ARCA_CODE,
} from './constants';

/** Error de validación previo al envío a ARCA (mensaje apto para mostrar al usuario). */
export class ArcaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArcaValidationError';
  }
}

export type ArcaVoucherInput = {
  voucherType: VoucherType;
  pointOfSale: number;
  number: number;
  issueDate: Date;
  dueDate: Date | null;
  customer: { taxId: string | null; taxCondition: CustomerTaxCondition };
  lines: { vatRate: number; subtotal: number; vatAmount: number; productType: ProductType }[];
  netTaxed: number;
  netNonTaxed: number;
  netExempt: number;
  vatAmount: number;
  total: number;
  perceptions: {
    type: PerceptionType;
    rate: number;
    base: number;
    amount: number;
    jurisdiction: string | null;
  }[];
  associated: {
    voucherType: VoucherType;
    pointOfSale: number;
    number: number;
    issueDate: Date;
    cuit: string;
  } | null;
};

export type WsfeVoucherRequest = {
  CantReg: number;
  PtoVta: number;
  CbteTipo: number;
  Concepto: 1 | 2 | 3;
  DocTipo: number;
  DocNro: number;
  CbteDesde: number;
  CbteHasta: number;
  CbteFch: string;
  ImpTotal: number;
  ImpTotConc: number;
  ImpNeto: number;
  ImpOpEx: number;
  ImpIVA: number;
  ImpTrib: number;
  FchServDesde?: string;
  FchServHasta?: string;
  FchVtoPago?: string;
  MonId: string;
  MonCotiz: number;
  CondicionIVAReceptorId: number;
  Iva?: { Id: number; BaseImp: number; Importe: number }[];
  Tributos?: { Id: number; Desc: string; BaseImp: number; Alic: number; Importe: number }[];
  CbtesAsoc?: { Tipo: number; PtoVta: number; Nro: number; Cuit: string; CbteFch: string }[];
};

const CLASS_C_CODES = [11, 12, 13];
const NOTE_TYPES: VoucherType[] = [
  'NOTA_CREDITO_A',
  'NOTA_CREDITO_B',
  'NOTA_CREDITO_C',
  'NOTA_DEBITO_A',
  'NOTA_DEBITO_B',
  'NOTA_DEBITO_C',
];

/** Redondea a 2 decimales (trabajando en centavos para evitar deriva de punto flotante). */
function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const toCents = (n: number): number => Math.round((n + Number.EPSILON) * 100);
const fromCents = (c: number): number => c / 100;

// Fechas en el huso de Argentina: no dependen de la zona horaria del servidor
const formatDate = (d: Date): string => formatFiscalDate(d, 'YYYYMMDD');
const fiscalDay = (d: Date) => moment(toFiscalDate(d)).utcOffset(ARGENTINA_UTC_OFFSET_MINUTES).startOf('day');

/**
 * Suma los centavos sobrantes al primer ítem (los ítems vienen por base descendente).
 * Si el sobrante es negativo y dejaría un valor < 0, el resto pasa al siguiente ítem.
 */
function spreadLeftover<T extends { base: number; importe: number }>(
  items: T[],
  field: 'base' | 'importe',
  leftover: number,
): void {
  let rest = leftover;
  for (const item of items) {
    if (rest === 0) return;
    const applied = rest > 0 ? rest : Math.max(rest, -item[field]);
    item[field] += applied;
    rest -= applied;
  }
}

/** Determina DocTipo/DocNro del receptor a partir de su condición y su documento. */
export function resolveReceptorDoc(
  taxCondition: CustomerTaxCondition,
  taxId: string | null,
): { docTipo: number; docNro: number } {
  const digits = (taxId ?? '').replace(/\D/g, '');
  const isEmpty = !digits || /^0+$/.test(digits);

  if (isEmpty) {
    if (taxCondition === 'CONSUMIDOR_FINAL') {
      return { docTipo: ARCA_DOC_TYPE.SIN_IDENTIFICAR, docNro: 0 };
    }
    throw new ArcaValidationError(
      'El cliente requiere CUIT o documento para emitir este comprobante',
    );
  }
  if (digits.length === 11) return { docTipo: ARCA_DOC_TYPE.CUIT, docNro: Number(digits) };
  if (digits.length >= 7 && digits.length <= 8) {
    return { docTipo: ARCA_DOC_TYPE.DNI, docNro: Number(digits) };
  }
  throw new ArcaValidationError(
    'El documento del cliente no es válido: debe ser un CUIT de 11 dígitos o un DNI de 7 u 8 dígitos',
  );
}

/** Concepto WSFE: 1 productos, 2 servicios, 3 ambos. Los combos cuentan como producto. */
export function resolveConcept(lines: { productType: ProductType }[]): 1 | 2 | 3 {
  const hasServices = lines.some((l) => l.productType === 'SERVICE');
  const hasProducts = lines.some((l) => l.productType !== 'SERVICE');
  if (hasServices && hasProducts) return 3;
  if (hasServices) return 2;
  return 1;
}

/** Valida que la fecha de emisión esté dentro de la ventana que admite ARCA (por día calendario argentino). */
export function assertIssueDateInWindow(issueDate: Date, concept: 1 | 2 | 3, today: Date): void {
  const max = ARCA_DATE_WINDOW_DAYS[concept];
  const diff = Math.abs(fiscalDay(issueDate).diff(fiscalDay(today), 'days'));
  if (diff > max) {
    throw new ArcaValidationError(
      `La fecha de emisión debe estar a no más de ${max} días de hoy para este tipo de comprobante`,
    );
  }
}

/** Arma el request WSFE (FECAESolicitar) de un comprobante. Función pura. */
export function buildWsfeVoucher(input: ArcaVoucherInput, today: Date): WsfeVoucherRequest {
  const code = VOUCHER_TYPE_TO_ARCA_CODE[input.voucherType];
  if (code === null || code === undefined) {
    throw new ArcaValidationError(
      `El tipo de comprobante ${input.voucherType} no se emite electrónicamente en ARCA`,
    );
  }
  const isClassC = CLASS_C_CODES.includes(code);

  const concept = resolveConcept(input.lines);
  assertIssueDateInWindow(input.issueDate, concept, today);

  const { docTipo, docNro } = resolveReceptorDoc(input.customer.taxCondition, input.customer.taxId);
  if (docTipo === ARCA_DOC_TYPE.SIN_IDENTIFICAR && input.total >= ARCA_CF_IDENTIFICATION_THRESHOLD) {
    throw new ArcaValidationError(
      'Es obligatorio identificar al consumidor final cuando el total alcanza el monto establecido por ARCA',
    );
  }

  // Comprobantes asociados (obligatorios en notas de crédito/débito)
  let cbtesAsoc: NonNullable<WsfeVoucherRequest['CbtesAsoc']> | undefined;
  if (NOTE_TYPES.includes(input.voucherType)) {
    if (!input.associated) {
      throw new ArcaValidationError(
        'La nota requiere la factura original asociada para informarla a ARCA',
      );
    }
    const assocCode = VOUCHER_TYPE_TO_ARCA_CODE[input.associated.voucherType];
    if (assocCode === null || assocCode === undefined) {
      throw new ArcaValidationError('El comprobante asociado no es un comprobante electrónico');
    }
    cbtesAsoc = [
      {
        Tipo: assocCode,
        PtoVta: input.associated.pointOfSale,
        Nro: input.associated.number,
        Cuit: input.associated.cuit.replace(/\D/g, ''),
        CbteFch: formatDate(input.associated.issueDate),
      },
    ];
  }

  // Tributos (percepciones)
  const tributos = input.perceptions.map((p) => ({
    Id: PERCEPTION_TO_ARCA_TRIBUTO[p.type],
    Desc: `Percepción ${p.type}${p.jurisdiction ? ` ${p.jurisdiction}` : ''}`,
    BaseImp: round2(p.base),
    Alic: round2(p.rate),
    Importe: round2(p.amount),
  }));
  const trib = tributos.reduce((acc, t) => acc + toCents(t.Importe), 0);

  let neto: number; // en centavos
  let ivaCents = 0;
  let totConc = 0;
  let opEx = 0;
  let iva: WsfeVoucherRequest['Iva'];

  if (isClassC) {
    // Clase C: sin discriminar IVA; todo el importe (menos tributos) va en ImpNeto
    neto = toCents(input.total) - trib;
  } else {
    // Los importes del encabezado son la fuente de verdad (lo que ve el cliente y
    // lo que se contabilizó). Las líneas solo sirven para repartir por alícuota.
    const byRate = new Map<string, { id: number; rate: number; base: number; vat: number }>();
    for (const line of input.lines) {
      if (line.subtotal <= 0 && line.vatAmount <= 0) continue;
      const key = String(line.vatRate);
      const id = VAT_RATE_TO_ARCA_ID[key];
      if (id === undefined) {
        throw new ArcaValidationError(`La alícuota de IVA ${key}% no es admitida por ARCA`);
      }
      const acc = byRate.get(key) ?? { id, rate: Number(line.vatRate), base: 0, vat: 0 };
      acc.base += toCents(line.subtotal);
      acc.vat += toCents(line.vatAmount);
      byRate.set(key, acc);
    }
    const groups = [...byRate.values()];
    const netTaxedCents = toCents(input.netTaxed);
    const vatCents = toCents(input.vatAmount);
    const sumBase = groups.reduce((a, g) => a + g.base, 0);
    const sumVat = groups.reduce((a, g) => a + g.vat, 0);

    if ((netTaxedCents > 0 || vatCents > 0) && sumBase <= 0) {
      throw new ArcaValidationError(
        'El comprobante tiene importe gravado pero sus líneas no informan base imponible',
      );
    }

    // Reparto proporcional de la base; los centavos sobrantes van a la mayor base
    const scaled = groups
      .map((g) => ({
        group: g,
        base: sumBase > 0 ? Math.round((netTaxedCents * g.base) / sumBase) : 0,
        importe: 0,
      }))
      .sort((x, y) => y.group.base - x.group.base);
    spreadLeftover(scaled, 'base', netTaxedCents - scaled.reduce((acc, x) => acc + x.base, 0));

    // El IVA solo puede ir a alícuotas distintas de 0% (ARCA rechaza Importe > 0 con Id 3)
    const vatGroups = scaled.filter((x) => x.group.rate > 0 && x.base > 0);
    if (vatCents > 0 && vatGroups.length === 0) {
      throw new ArcaValidationError(
        'El comprobante informa IVA pero no tiene líneas con alícuota mayor a 0%',
      );
    }
    if (vatGroups.length > 0) {
      const vatWeight = vatGroups.reduce((acc, x) => acc + x.group.vat, 0);
      const baseWeight = vatGroups.reduce((acc, x) => acc + x.group.base, 0);
      for (const x of vatGroups) {
        x.importe =
          vatWeight > 0
            ? Math.round((vatCents * x.group.vat) / vatWeight)
            : Math.round((vatCents * x.group.base) / baseWeight);
      }
      spreadLeftover(vatGroups, 'importe', vatCents - vatGroups.reduce((acc, x) => acc + x.importe, 0));
    }

    iva = [...scaled]
      .sort((x, y) => groups.indexOf(x.group) - groups.indexOf(y.group))
      .map((x) => ({
      Id: x.group.id,
      BaseImp: fromCents(x.base),
      Importe: fromCents(x.importe),
    }));
    neto = netTaxedCents;
    ivaCents = vatCents;
    totConc = toCents(input.netNonTaxed);
    opEx = toCents(input.netExempt);
  }

  const totalCents = totConc + neto + opEx + ivaCents + trib;
  if (Math.abs(totalCents - toCents(input.total)) > 1) {
    throw new ArcaValidationError(
      'Los importes del comprobante (neto, IVA, no gravado, exento y percepciones) no coinciden con el total almacenado',
    );
  }

  const voucher: WsfeVoucherRequest = {
    CantReg: 1,
    PtoVta: input.pointOfSale,
    CbteTipo: code,
    Concepto: concept,
    DocTipo: docTipo,
    DocNro: docNro,
    CbteDesde: input.number,
    CbteHasta: input.number,
    CbteFch: formatDate(input.issueDate),
    ImpTotal: fromCents(totalCents),
    ImpTotConc: fromCents(totConc),
    ImpNeto: fromCents(neto),
    ImpOpEx: fromCents(opEx),
    ImpIVA: fromCents(ivaCents),
    ImpTrib: fromCents(trib),
    MonId: 'PES',
    MonCotiz: 1,
    CondicionIVAReceptorId: ARCA_RECEPTOR_IVA_CONDITION[input.customer.taxCondition],
  };

  if (concept !== 1) {
    // Período del servicio = fecha de emisión; el vencimiento no puede ser anterior
    if (input.dueDate && fiscalDay(input.dueDate).isBefore(fiscalDay(input.issueDate))) {
      throw new ArcaValidationError('El vencimiento no puede ser anterior a la fecha de emisión');
    }
    const due = input.dueDate ?? input.issueDate;
    voucher.FchServDesde = formatDate(input.issueDate);
    voucher.FchServHasta = formatDate(input.issueDate);
    voucher.FchVtoPago = formatDate(due);
  }
  if (iva && iva.length > 0) voucher.Iva = iva;
  if (tributos.length > 0) voucher.Tributos = tributos;
  if (cbtesAsoc) voucher.CbtesAsoc = cbtesAsoc;
  return voucher;
}
