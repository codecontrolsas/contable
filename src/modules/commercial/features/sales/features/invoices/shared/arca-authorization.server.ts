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

function arcaVoucherCode(voucherType: VoucherType): number {
  const code = VOUCHER_TYPE_TO_ARCA_CODE[voucherType];
  if (code === null || code === undefined) {
    throw new ArcaValidationError(`El tipo de comprobante ${voucherType} no se emite electrónicamente en ARCA`);
  }
  return code;
}

const formatFullNumber = (pointOfSale: number, number: number) =>
  `${String(pointOfSale).padStart(4, '0')}-${String(number).padStart(8, '0')}`;

export type ReservedArcaNumber = {
  afip: Afip;
  number: number;
  recovered?: { cae: string; caeExpiry: Date };
};

/**
 * Reserva el número que asignará ARCA, dentro de la transacción de confirmación:
 * 1. Toma un advisory lock por empresa + punto de venta + tipo (serializa las confirmaciones).
 * 2. Consulta el último autorizado.
 * 3. Si un intento anterior ya obtuvo CAE (quedó en arca_requests) y es el último de ARCA,
 *    lo recupera en vez de pedir otro.
 * 4. Si no, el número es last + 1 (no puede existir localmente).
 * 5. Guarda el fullNumber. El `number` se guarda en authorizeReservedInvoice, después del log:
 *    modificar una columna de un índice único toma un lock FOR UPDATE sobre la fila, y el
 *    insert en arca_requests (otra conexión, con FK a la factura) quedaría bloqueado.
 */
export async function reserveArcaNumber(
  tx: Tx,
  inv: { id: string; companyId: string; pointOfSaleId: string; pointOfSaleNumber: number; voucherType: VoucherType },
): Promise<ReservedArcaNumber> {
  const cbteTipo = arcaVoucherCode(inv.voucherType);
  const lockKey = `${inv.companyId}:${inv.pointOfSaleId}:${inv.voucherType}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text))`;

  const afip = await callArca(() => createArcaClient(inv.companyId, 'wsfe'));
  const last = await callArca(() => getLastAuthorized(afip, inv.pointOfSaleNumber, cbteTipo));

  let number = last + 1;
  let recovered: ReservedArcaNumber['recovered'];

  if (last > 0) {
    const approved = await tx.arcaRequest.findFirst({
      where: { invoiceId: inv.id, result: 'A', cae: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { cae: true },
    });
    if (approved?.cae) {
      const info = await callArca(() => getVoucherInfo(afip, last, inv.pointOfSaleNumber, cbteTipo));
      if (info && info.cae === approved.cae) {
        number = last;
        recovered = { cae: info.cae, caeExpiry: info.caeExpiry };
      }
    }
  }

  const taken = await tx.salesInvoice.findFirst({
    where: { pointOfSaleId: inv.pointOfSaleId, voucherType: inv.voucherType, number, id: { not: inv.id } },
    select: { id: true },
  });
  if (taken) throw new ArcaNumberConflictError(number);

  await tx.salesInvoice.update({
    where: { id: inv.id },
    data: { fullNumber: formatFullNumber(inv.pointOfSaleNumber, number) },
  });

  return recovered ? { afip, number, recovered } : { afip, number };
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

/**
 * Pide el CAE del número reservado (o guarda el recuperado) y lo deja en la factura junto con
 * el número. Cada llamada a FECAESolicitar queda en arca_requests (prisma global: sobrevive al
 * rollback). `linkLogToInvoice: false` cuando la factura se creó en esta misma transacción
 * (todavía no existe para otra conexión y la FK fallaría).
 */
export async function authorizeReservedInvoice(
  tx: Tx,
  invoiceId: string,
  reserved: ReservedArcaNumber,
  options: { linkLogToInvoice?: boolean } = {},
): Promise<{ cae: string; caeExpiry: Date }> {
  if (reserved.recovered) {
    await tx.salesInvoice.update({
      where: { id: invoiceId },
      data: { number: reserved.number, cae: reserved.recovered.cae, caeExpiryDate: reserved.recovered.caeExpiry },
    });
    return reserved.recovered;
  }

  const invoice = await tx.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId }, select: INVOICE_FOR_ARCA_SELECT });
  const request: WsfeVoucherRequest = buildWsfeVoucher(await toVoucherInput(tx, invoice, reserved.number), new Date());
  const logBase = {
    companyId: invoice.companyId,
    invoiceId: options.linkLogToInvoice === false ? undefined : invoice.id,
    method: 'FECAESolicitar',
    request,
  };

  let result: Awaited<ReturnType<typeof authorizeVoucher>>;
  try {
    result = await authorizeVoucher(reserved.afip, request);
  } catch (error) {
    const failure = new ArcaCommunicationError(error);
    await logArcaRequest({ ...logBase, response: { error: failure.message }, result: 'R', observations: failure.message });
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

  await tx.salesInvoice.update({
    where: { id: invoiceId },
    data: { number: reserved.number, cae: result.cae, caeExpiryDate: result.caeExpiry },
  });
  return { cae: result.cae, caeExpiry: result.caeExpiry };
}
