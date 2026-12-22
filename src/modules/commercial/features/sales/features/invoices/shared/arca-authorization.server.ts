import 'server-only';

import type { Afip } from 'afip.ts';

import type { Prisma } from '@/generated/prisma/client';
import type { VoucherType } from '@/generated/prisma/enums';
import {
  ArcaNotConfiguredError,
  authorizeVoucher,
  createArcaClient,
  getLastAuthorized,
  getVoucherInfo,
  logArcaRequest,
} from '@/shared/lib/arca';
import { VOUCHER_TYPE_TO_ARCA_CODE } from '@/shared/lib/arca/constants';
import {
  ArcaValidationError,
  buildWsfeVoucher,
  type ArcaVoucherInput,
  type WsfeVoucherRequest,
} from '@/shared/lib/arca/voucher-mapping';
import { parseFiscalDate } from '@/shared/utils/fiscal-date';
import { isCreditNote, isDebitNote } from '@/modules/commercial/shared/voucher-utils';

type Tx = Prisma.TransactionClient;

/** ARCA rechazó el comprobante (Resultado 'R'): la transacción se revierte y la factura sigue en borrador. */
export class ArcaRejectedError extends Error {
  observations: string[];
  errors: string[];

  constructor(observations: string[], errors: string[]) {
    const detail = [...errors, ...observations].join('; ');
    super(detail ? `ARCA rechazó el comprobante: ${detail}` : 'ARCA rechazó el comprobante');
    this.name = 'ArcaRejectedError';
    this.observations = observations;
    this.errors = errors;
  }
}

/** El número que asigna ARCA ya lo tiene otro comprobante local del mismo punto de venta y tipo. */
export class ArcaNumberConflictError extends Error {
  constructor(number: number) {
    super(
      `ARCA asigna el número ${number}, que ya existe en este punto de venta. Usá un punto de venta dado de alta solo para factura electrónica.`,
    );
    this.name = 'ArcaNumberConflictError';
  }
}

/** Falla al hablar con ARCA (red, WSAA, error del servicio): no se sabe nada del comprobante. */
export class ArcaCommunicationError extends Error {
  constructor(cause: unknown) {
    const message = cause instanceof Error ? cause.message : String(cause);
    super(message.startsWith('ARCA') ? message : `Error de comunicación con ARCA: ${message}`);
    this.name = 'ArcaCommunicationError';
  }
}

/**
 * La transacción venció mientras se esperaba a ARCA: no se sabe si autorizó. El reintento sobre el
 * mismo comprobante (factura: su id; ND/NC por diferencia de cambio: recibo + factura original +
 * tipo) encuentra el intento en arca_requests y recupera el CAE si ARCA lo había autorizado.
 */
export class ArcaTransactionTimeoutError extends ArcaCommunicationError {
  constructor() {
    super(new Error('timeout'));
    this.message =
      'La confirmación tardó demasiado esperando a ARCA y se canceló. Volvé a confirmar sin modificar los datos: si ARCA llegó a autorizar el comprobante, se recupera su CAE en lugar de pedir otro.';
    this.name = 'ArcaTransactionTimeoutError';
  }
}

/** Editar o anular un borrador con un intento recuperable perdería el CAE que ARCA pudo haber dado. */
export const PENDING_ARCA_AUTHORIZATION_ERROR =
  'Este borrador tiene una autorización pendiente en ARCA: confirmalo para recuperarla';

export type ArcaFailure = { error: string; arca?: { observations: string[]; errors: string[] } };

/**
 * Traduce un error de la autorización a la respuesta que ve el usuario. Devuelve null si el
 * error no es de ARCA (base de datos, bugs): esos se siguen propagando.
 */
export function arcaFailure(error: unknown): ArcaFailure | null {
  if (error instanceof ArcaRejectedError) {
    return { error: error.message, arca: { observations: error.observations, errors: error.errors } };
  }
  if (
    error instanceof ArcaValidationError ||
    error instanceof ArcaNotConfiguredError ||
    error instanceof ArcaNumberConflictError ||
    error instanceof ArcaCommunicationError
  ) {
    return { error: error.message };
  }
  return null;
}

/** Ejecuta una llamada a ARCA: la falta de credencial se propaga tal cual, el resto se traduce. */
async function callArca<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ArcaNotConfiguredError || error instanceof ArcaCommunicationError) throw error;
    throw new ArcaCommunicationError(error);
  }
}

/** La transacción interactiva venció (P2028 / "Transaction already closed"). */
function isTransactionClosed(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ((error as { code?: unknown }).code === 'P2028') return true;
  const message = error instanceof Error ? error.message : '';
  return /Transaction already closed|Transaction not found|expired transaction/i.test(message);
}

/**
 * Operación de base de datos posterior a una llamada a ARCA: si la transacción venció mientras
 * se esperaba a ARCA, se informa en castellano (el reintento recupera el CAE si ARCA autorizó).
 */
async function afterArca<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isTransactionClosed(error)) throw new ArcaTransactionTimeoutError();
    throw error;
  }
}

function arcaVoucherCode(voucherType: VoucherType): number {
  const code = VOUCHER_TYPE_TO_ARCA_CODE[voucherType];
  if (code === null || code === undefined) {
    throw new ArcaValidationError(`El tipo de comprobante ${voucherType} no se emite electrónicamente en ARCA`);
  }
  return code;
}

const formatFullNumber = (pointOfSale: number, number: number) =>
  `${String(pointOfSale).padStart(4, '0')}-${String(number).padStart(8, '0')}`;

/** CUIT y ambiente de la credencial con la que se autoriza (se guardan con el CAE y en el log). */
export type ArcaIssuer = { cuit: string; environment: string };

export type ReservedArcaNumber = {
  afip: Afip;
  number: number;
  issuer: ArcaIssuer | null;
  recovered?: { cae: string; caeExpiry: Date };
};

/**
 * Clave estable de una ND/NC por diferencia de cambio entre reintentos del recibo. Si el recibo
 * se revierte, la nota se vuelve a crear con otro id: sus intentos se buscan por esta clave, que
 * viaja en el request guardado en arca_requests (`_context`).
 */
export type ArcaAttemptContext = { receiptId: string; originalInvoiceId: string; voucherType: VoucherType };

const AUTHORIZE_METHOD = 'FECAESolicitar';

type ArcaAttempt = { result: string | null; cae: string | null; request: unknown; response: unknown };

/**
 * Cómo terminó un FECAESolicitar registrado:
 * - 'approved': ARCA aprobó y devolvió CAE.
 * - 'no-response': no hubo respuesta de ARCA (red, timeout): pudo haber autorizado o no.
 * - null: ARCA respondió con un rechazo, el intento sin respuesta ya se resolvió como no autorizado
 *   (`response.resolved`), o no hay intento: no hay nada que recuperar.
 */
function classifyAttempt(attempt: ArcaAttempt | null): 'approved' | 'no-response' | null {
  if (!attempt) return null;
  if (attempt.result === 'A' && attempt.cae) return 'approved';
  const response = attempt.response && typeof attempt.response === 'object' ? (attempt.response as Record<string, unknown>) : {};
  if (response.noResponse === true) return 'no-response';
  return null;
}

type AttemptKey = { invoiceId: string } | { companyId: string; context: ArcaAttemptContext };

/** Último FECAESolicitar del comprobante (cualquier resultado): por factura o por clave de la nota. */
async function findLastAttempt(
  client: { arcaRequest: Pick<Tx['arcaRequest'], 'findFirst'> },
  key: AttemptKey,
): Promise<ArcaAttempt | null> {
  const where: Prisma.ArcaRequestWhereInput =
    'invoiceId' in key
      ? { invoiceId: key.invoiceId, method: AUTHORIZE_METHOD }
      : {
          companyId: key.companyId,
          method: AUTHORIZE_METHOD,
          AND: [
            { request: { path: ['_context', 'receiptId'], equals: key.context.receiptId } },
            { request: { path: ['_context', 'originalInvoiceId'], equals: key.context.originalInvoiceId } },
            { request: { path: ['_context', 'voucherType'], equals: key.context.voucherType } },
          ],
        };
  return client.arcaRequest.findFirst({
    where,
    orderBy: { createdAt: 'desc' },
    select: { result: true, cae: true, request: true, response: true },
  });
}

/**
 * Fecha con la que ARCA aprobó una ND/NC por diferencia de cambio (último intento por clave del
 * recibo, aprobado): el mediodía argentino del CbteFch enviado. Si el recibo se reintenta otro día,
 * la nota se recrea con esa fecha para que la recuperación coincida con lo autorizado. Null si el
 * último intento no fue aprobado (sin respuesta, rechazo o ninguno): la nota usa la fecha de hoy.
 */
export async function approvedAttemptIssueDate(
  client: { arcaRequest: Pick<Tx['arcaRequest'], 'findFirst'> },
  key: { companyId: string; context: ArcaAttemptContext },
): Promise<Date | null> {
  const attempt = await findLastAttempt(client, key);
  if (classifyAttempt(attempt) !== 'approved') return null;
  const sent = attempt?.request && typeof attempt.request === 'object' ? (attempt.request as Record<string, unknown>) : {};
  return typeof sent.CbteFch === 'string' && /^\d{8}$/.test(sent.CbteFch) ? parseFiscalDate(sent.CbteFch) : null;
}

/**
 * Hay un intento anterior que puede haber quedado autorizado en ARCA (aprobado con CAE o sin
 * respuesta). En ese caso la confirmación debe intentar recuperarlo aunque la fecha de emisión
 * ya esté fuera de la ventana de ARCA.
 */
export async function hasRecoverableArcaAttempt(
  client: { arcaRequest: Pick<Tx['arcaRequest'], 'findFirst'> },
  invoiceId: string,
): Promise<boolean> {
  return classifyAttempt(await findLastAttempt(client, { invoiceId })) !== null;
}

/**
 * Un intento sin respuesta que ARCA no autorizó (N no existe o es de otro comprobante) se cierra
 * con una fila de resolución en arca_requests (prisma global: sobrevive al rollback). Desde ahí
 * classifyAttempt devuelve null y el borrador deja de estar bloqueado para editarlo o anularlo,
 * aunque la confirmación falle después (p. ej. por la ventana de fechas).
 */
async function resolveNotAuthorized(
  inv: { id: string; companyId: string },
  sent: Record<string, unknown>,
  sentNumber: number,
  attemptContext: ArcaAttemptContext | undefined,
) {
  await logArcaRequest({
    companyId: inv.companyId,
    invoiceId: attemptContext ? undefined : inv.id,
    method: AUTHORIZE_METHOD,
    request: { ...sent, ...(attemptContext ? { _context: attemptContext } : {}) },
    response: { resolved: 'not-authorized', number: sentNumber },
    result: 'R',
    observations: `El intento sin respuesta (número ${sentNumber}) no quedó autorizado en ARCA`,
  });
}

const sameCents = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100);

/** El comprobante N de ARCA es el que envió esta factura (tipo, receptor, total y fecha). */
function matchesSentVoucher(
  sent: Record<string, unknown>,
  info: { cbteTipo: number; docTipo: number; docNro: number; impTotal: number; cbteFch: string },
): boolean {
  return (
    Number(sent.CbteTipo) === info.cbteTipo &&
    Number(sent.DocTipo) === info.docTipo &&
    Number(sent.DocNro) === info.docNro &&
    sameCents(Number(sent.ImpTotal), info.impTotal) &&
    String(sent.CbteFch) === info.cbteFch
  );
}

const VOUCHER_FIELD_LABELS: Array<[keyof WsfeVoucherRequest, string]> = [
  ['PtoVta', 'punto de venta'],
  ['CbteTipo', 'tipo de comprobante'],
  ['DocTipo', 'documento del cliente'],
  ['DocNro', 'documento del cliente'],
  ['ImpTotal', 'total'],
  ['CbteFch', 'fecha de emisión'],
];

/** Datos que identifican el comprobante en ARCA y difieren entre lo enviado y lo que se enviaría hoy. */
function changedVoucherFields(sent: Record<string, unknown>, current: WsfeVoucherRequest): string[] {
  const changed = VOUCHER_FIELD_LABELS.filter(([field]) =>
    field === 'ImpTotal'
      ? !sameCents(Number(sent.ImpTotal), current.ImpTotal)
      : String(sent[field]) !== String(current[field]),
  ).map(([, label]) => label);
  return [...new Set(changed)];
}

/**
 * Antes de aceptar una recuperación: el comprobante tiene que seguir siendo el que se envió. Si
 * cambió (se editó el borrador, el cliente o el tipo de cambio del recibo), recuperar dejaría en el
 * sistema datos distintos de los autorizados y pedir otro número duplicaría el comprobante en ARCA.
 */
async function assertUnchangedSinceAttempt(tx: Tx, invoiceId: string, sent: Record<string, unknown>, number: number) {
  const invoice = await tx.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId }, select: INVOICE_FOR_ARCA_SELECT });
  // "Hoy" = la fecha de emisión: la ventana de fechas de ARCA no aplica a lo que ya se envió
  const current = buildWsfeVoucher(await toVoucherInput(tx, invoice, number), invoice.issueDate);
  const changed = changedVoucherFields(sent, current);
  if (changed.length > 0) {
    throw new ArcaValidationError(
      `El comprobante cambió después de enviarlo a ARCA (${changed.join(', ')}) y ARCA ya autorizó el número ${number} con los datos anteriores. Restaurá esos datos y volvé a confirmar para recuperar el CAE.`,
    );
  }
}

/**
 * Reserva el número que asignará ARCA, dentro de la transacción de confirmación:
 * 1. Toma un advisory lock por empresa + punto de venta + tipo (serializa las confirmaciones).
 * 2. Consulta el último autorizado.
 * 3. Recuperación: si el último FECAESolicitar de esta factura fue aprobado, o quedó sin
 *    respuesta, consulta en ARCA el número N que se envió (no el último: otra factura pudo
 *    autorizarse después). Aprobado → coincide por CAE; sin respuesta → por tipo, receptor,
 *    total y fecha. Si coincide y ningún comprobante local tiene N, lo recupera sin pedir otro CAE,
 *    siempre que el comprobante no haya cambiado desde el envío (si cambió, error explícito).
 *    Un intento sin respuesta que no coincide queda resuelto como "no autorizado"
 *    (resolveNotAuthorized). Un rechazo de ARCA no se recupera. Las ND/NC por diferencia de cambio buscan su intento por
 *    `attemptContext` (el id de la nota cambia en cada reintento del recibo).
 * 4. Si no, el número es last + 1 (no puede existir localmente).
 * 5. Guarda el fullNumber. El `number` se guarda en authorizeReservedInvoice, después del log:
 *    modificar una columna de un índice único toma un lock FOR UPDATE sobre la fila, y el
 *    insert en arca_requests (otra conexión, con FK a la factura) quedaría bloqueado.
 */
export async function reserveArcaNumber(
  tx: Tx,
  inv: { id: string; companyId: string; pointOfSaleId: string; pointOfSaleNumber: number; voucherType: VoucherType },
  options: { attemptContext?: ArcaAttemptContext } = {},
): Promise<ReservedArcaNumber> {
  const cbteTipo = arcaVoucherCode(inv.voucherType);
  const lockKey = `${inv.companyId}:${inv.pointOfSaleId}:${inv.voucherType}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text))`;

  const afip = await callArca(() => createArcaClient(inv.companyId, 'wsfe'));
  const last = await callArca(() => getLastAuthorized(afip, inv.pointOfSaleNumber, cbteTipo));
  const credential = await afterArca(() =>
    tx.arcaCredential.findFirst({
      where: { companyId: inv.companyId, isActive: true, certificate: { not: null } },
      select: { cuit: true, environment: true },
    }),
  );
  const issuer: ArcaIssuer | null = credential ? { cuit: credential.cuit, environment: credential.environment } : null;

  const isTakenLocally = async (number: number) =>
    Boolean(
      await afterArca(() =>
        tx.salesInvoice.findFirst({
          where: { pointOfSaleId: inv.pointOfSaleId, voucherType: inv.voucherType, number, id: { not: inv.id } },
          select: { id: true },
        }),
      ),
    );

  let recovered: ReservedArcaNumber['recovered'];
  let number = last + 1;

  const attemptKey: AttemptKey = options.attemptContext
    ? { companyId: inv.companyId, context: options.attemptContext }
    : { invoiceId: inv.id };
  const attempt = await afterArca(() => findLastAttempt(tx, attemptKey));
  const kind = classifyAttempt(attempt);
  const sent =
    attempt && attempt.request && typeof attempt.request === 'object' ? (attempt.request as Record<string, unknown>) : null;
  const sentNumber = Number(sent?.CbteDesde);
  if (kind && sent && Number.isInteger(sentNumber) && sentNumber > 0) {
    const info = await callArca(() => getVoucherInfo(afip, sentNumber, inv.pointOfSaleNumber, cbteTipo));
    const matches = info && (kind === 'approved' ? info.cae === attempt?.cae : matchesSentVoucher(sent, info));
    if (info && matches && !(await isTakenLocally(sentNumber))) {
      await afterArca(() => assertUnchangedSinceAttempt(tx, inv.id, sent, sentNumber));
      number = sentNumber;
      recovered = { cae: info.cae, caeExpiry: info.caeExpiry };
    } else if (kind === 'no-response' && !matches) {
      // ARCA no tiene N, o lo tiene otro comprobante: el intento sin respuesta no se autorizó
      await resolveNotAuthorized(inv, sent, sentNumber, options.attemptContext);
    }
  }

  if (!recovered && (await isTakenLocally(number))) throw new ArcaNumberConflictError(number);

  await afterArca(() =>
    tx.salesInvoice.update({
      where: { id: inv.id },
      data: { fullNumber: formatFullNumber(inv.pointOfSaleNumber, number) },
    }),
  );

  return recovered ? { afip, number, issuer, recovered } : { afip, number, issuer };
}

const INVOICE_FOR_ARCA_SELECT = {
  id: true,
  companyId: true,
  voucherType: true,
  issueDate: true,
  dueDate: true,
  netTaxed: true,
  netNonTaxed: true,
  netExempt: true,
  vatAmount: true,
  total: true,
  pointOfSale: { select: { number: true } },
  customer: { select: { taxId: true, taxCondition: true } },
  lines: { select: { vatRate: true, subtotal: true, vatAmount: true, product: { select: { type: true } } } },
  perceptions: { select: { type: true, rate: true, baseAmount: true, amount: true, jurisdiction: true } },
  originalInvoice: {
    select: {
      voucherType: true,
      number: true,
      fullNumber: true,
      issueDate: true,
      cae: true,
      pointOfSale: { select: { number: true, afipEnabled: true } },
    },
  },
} satisfies Prisma.SalesInvoiceSelect;

type InvoiceForArca = Prisma.SalesInvoiceGetPayload<{ select: typeof INVOICE_FOR_ARCA_SELECT }>;

/** Comprobante asociado de una NC/ND: la factura original, ya numerada (y con CAE si es electrónica). */
async function resolveAssociated(tx: Tx, invoice: InvoiceForArca): Promise<ArcaVoucherInput['associated']> {
  if (!isCreditNote(invoice.voucherType) && !isDebitNote(invoice.voucherType)) return null;
  const original = invoice.originalInvoice;
  if (!original) return null; // buildWsfeVoucher informa que falta la factura original

  if (original.number === null) {
    throw new ArcaValidationError(
      `La factura original ${original.fullNumber} todavía es un borrador sin número: confirmala antes de autorizar la nota`,
    );
  }
  if (original.pointOfSale.afipEnabled && !original.cae) {
    throw new ArcaValidationError(
      `La factura original ${original.fullNumber} no tiene CAE: no se puede informar como comprobante asociado`,
    );
  }

  const credential = await tx.arcaCredential.findFirst({
    where: { companyId: invoice.companyId, isActive: true, certificate: { not: null } },
    select: { cuit: true },
  });
  if (!credential) {
    throw new ArcaNotConfiguredError(
      'La empresa no tiene una credencial ARCA activa con certificado. Configurala en Facturación electrónica.',
    );
  }

  return {
    voucherType: original.voucherType,
    pointOfSale: original.pointOfSale.number,
    number: original.number,
    issueDate: original.issueDate,
    cuit: credential.cuit,
  };
}

async function toVoucherInput(tx: Tx, invoice: InvoiceForArca, number: number): Promise<ArcaVoucherInput> {
  return {
    voucherType: invoice.voucherType,
    pointOfSale: invoice.pointOfSale.number,
    number,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    customer: { taxId: invoice.customer.taxId, taxCondition: invoice.customer.taxCondition },
    lines: invoice.lines.map((line) => ({
      vatRate: Number(line.vatRate),
      subtotal: Number(line.subtotal),
      vatAmount: Number(line.vatAmount),
      productType: line.product.type,
    })),
    // Importes del encabezado: son la fuente de verdad (las líneas solo reparten por alícuota)
    netTaxed: Number(invoice.netTaxed),
    netNonTaxed: Number(invoice.netNonTaxed),
    netExempt: Number(invoice.netExempt),
    vatAmount: Number(invoice.vatAmount),
    total: Number(invoice.total),
    perceptions: invoice.perceptions.map((p) => ({
      type: p.type,
      rate: Number(p.rate),
      base: Number(p.baseAmount),
      amount: Number(p.amount),
      jurisdiction: p.jurisdiction,
    })),
    associated: await resolveAssociated(tx, invoice),
  };
}

async function buildRequestForInvoice(tx: Tx, invoiceId: string, number: number, options: { skipDateWindow?: boolean } = {}) {
  const invoice = await tx.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId }, select: INVOICE_FOR_ARCA_SELECT });
  // "Hoy" = la fecha de emisión cuando la ventana no aplica (recuperación de lo ya enviado)
  const today = options.skipDateWindow ? invoice.issueDate : new Date();
  const request: WsfeVoucherRequest = buildWsfeVoucher(await toVoucherInput(tx, invoice, number), today);
  return { invoice, request };
}

/**
 * Valida un comprobante como si se fuera a enviar a ARCA (receptor, importes, alícuotas,
 * fecha, comprobante asociado) sin reservar número ni llamar a ARCA. Tira ArcaValidationError.
 * Sirve para validar varios comprobantes antes de autorizar el primero.
 * Con `attemptKey` (ND/NC por diferencia de cambio) la ventana de fechas no se valida si la nota
 * tiene un intento recuperable, como hace confirmInvoice: hay que poder recuperarlo aunque la fecha
 * ya no entre (si termina pidiendo un CAE nuevo, authorizeReservedInvoice vuelve a validarla).
 */
export async function validateArcaInvoice(
  tx: Tx,
  invoiceId: string,
  options: { attemptKey?: { companyId: string; context: ArcaAttemptContext } } = {},
): Promise<void> {
  const skipDateWindow = options.attemptKey
    ? classifyAttempt(await findLastAttempt(tx, options.attemptKey)) !== null
    : false;
  await buildRequestForInvoice(tx, invoiceId, 1, { skipDateWindow });
}

/**
 * Pide el CAE del número reservado (o guarda el recuperado) y lo deja en la factura junto con
 * el número. Cada llamada a FECAESolicitar queda en arca_requests (prisma global: sobrevive al
 * rollback); si no hubo respuesta de ARCA, el log lo marca con `noResponse` para poder
 * recuperarlo en el reintento. `linkLogToInvoice: false` cuando la factura se creó en esta
 * misma transacción (todavía no existe para otra conexión y la FK fallaría); en ese caso
 * `attemptContext` deja en el log la clave con la que el reintento encuentra el intento.
 * El request guardado lleva además `_emisor` (CUIT y ambiente de la credencial). Con el CAE se
 * guarda el ambiente (`arcaEnvironment`): un CAE de homologación no tiene validez fiscal.
 */
export async function authorizeReservedInvoice(
  tx: Tx,
  invoiceId: string,
  reserved: ReservedArcaNumber,
  options: { linkLogToInvoice?: boolean; attemptContext?: ArcaAttemptContext } = {},
): Promise<{ cae: string; caeExpiry: Date }> {
  const arcaEnvironment = reserved.issuer?.environment ?? null;
  if (reserved.recovered) {
    const recovered = reserved.recovered;
    await afterArca(() =>
      tx.salesInvoice.update({
        where: { id: invoiceId },
        data: { number: reserved.number, cae: recovered.cae, caeExpiryDate: recovered.caeExpiry, arcaEnvironment },
      }),
    );
    return recovered;
  }

  const { invoice, request } = await buildRequestForInvoice(tx, invoiceId, reserved.number);
  const logBase = {
    companyId: invoice.companyId,
    invoiceId: options.linkLogToInvoice === false ? undefined : invoice.id,
    method: AUTHORIZE_METHOD,
    // Lo que se envía a ARCA más datos propios (prefijo _) para recuperar el intento y armar el QR
    request: {
      ...request,
      ...(reserved.issuer ? { _emisor: reserved.issuer } : {}),
      ...(options.attemptContext ? { _context: options.attemptContext } : {}),
    },
  };

  let result: Awaited<ReturnType<typeof authorizeVoucher>>;
  try {
    result = await authorizeVoucher(reserved.afip, request);
  } catch (error) {
    const failure = new ArcaCommunicationError(error);
    await logArcaRequest({
      ...logBase,
      response: { error: failure.message, noResponse: true },
      result: 'R',
      observations: failure.message,
    });
    throw failure;
  }

  const approved = result.approved && Boolean(result.cae) && Boolean(result.caeExpiry);
  const messages = [...result.errors, ...result.observations].join('\n');
  await logArcaRequest({
    ...logBase,
    response: {
      approved: result.approved,
      cae: result.cae ?? null,
      caeExpiry: result.caeExpiry ? result.caeExpiry.toISOString() : null,
      observations: result.observations,
      errors: result.errors,
    },
    cae: approved ? result.cae : undefined,
    result: approved ? 'A' : 'R',
    observations: messages || undefined,
  });

  if (!approved || !result.cae || !result.caeExpiry) {
    throw new ArcaRejectedError(result.observations, result.errors);
  }

  const cae = result.cae;
  const caeExpiry = result.caeExpiry;
  await afterArca(() =>
    tx.salesInvoice.update({
      where: { id: invoiceId },
      data: { number: reserved.number, cae, caeExpiryDate: caeExpiry, arcaEnvironment },
    }),
  );
  return { cae, caeExpiry };
}
