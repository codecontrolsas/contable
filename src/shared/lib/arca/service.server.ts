import 'server-only';

import moment from 'moment';

import type { Prisma } from '@/generated/prisma/client';
import type { CustomerTaxCondition } from '@/generated/prisma/enums';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';

import { createArcaClient } from './client.server';
import type { WsfeVoucherRequest } from './voucher-mapping';

import type { Afip } from 'afip.ts';

type ArcaItem = { Code?: number; Msg?: string };

/** Normaliza el listado de errores/observaciones de WSFE (el parser SOAP a veces devuelve un objeto suelto). */
function extractMessages(container: unknown, key: 'Err' | 'Obs'): string[] {
  if (!container || typeof container !== 'object') return [];
  const raw = (container as Record<string, unknown>)[key];
  const items: ArcaItem[] = Array.isArray(raw) ? raw : raw ? [raw as ArcaItem] : [];
  return items.map((i) => `[${i.Code ?? '?'}] ${i.Msg ?? ''}`.trim());
}

type ArcaErrorItem = { Code?: number; Msg?: string };

/** Lista de errores de una respuesta WSFE (objeto `{ Err }` con uno o varios ítems). */
function extractErrorItems(container: unknown): ArcaErrorItem[] {
  if (!container || typeof container !== 'object') return [];
  const raw = (container as { Err?: unknown }).Err;
  return Array.isArray(raw) ? raw : raw ? [raw as ArcaErrorItem] : [];
}

/** Código 602 de WSFE: "Sin resultados" (el comprobante o los datos consultados no existen). */
const ARCA_NO_RESULTS_CODE = 602;

/** Tira si hay errores que no sean 602; devuelve true si el único resultado es "sin resultados". */
function assertOnlyNoResults(container: unknown, context: string): boolean {
  const items = extractErrorItems(container);
  if (items.length === 0) return false;
  if (items.every((i) => i.Code === ARCA_NO_RESULTS_CODE)) return true;
  throw new Error(`ARCA devolvió un error en ${context}: ${extractMessages(container, 'Err').join('; ')}`);
}

/** Último número autorizado para un punto de venta y tipo de comprobante (FECompUltimoAutorizado). */
export async function getLastAuthorized(
  afip: Afip,
  ptoVta: number,
  cbteTipo: number,
): Promise<number> {
  const result = await afip.electronicBillingService.getLastVoucher(ptoVta, cbteTipo);
  const errors = extractMessages(result.Errors, 'Err');
  if (errors.length > 0) {
    throw new Error(`ARCA no devolvió el último comprobante autorizado: ${errors.join('; ')}`);
  }
  return result.CbteNro;
}

/**
 * Solicita el CAE (FECAESolicitar) con el número explícito del request (CbteDesde/CbteHasta);
 * no usa createNextVoucher porque el número ya viene reservado.
 *
 * WsfeVoucherRequest incluye CondicionIVAReceptorId (RG 5616), que IVoucher de afip.ts no declara:
 * al ser un tipo estructural más ancho es asignable sin cast, y afip.ts lo reenvía al SOAP
 * (hace un spread del request).
 */
export async function authorizeVoucher(
  afip: Afip,
  req: WsfeVoucherRequest,
): Promise<{
  approved: boolean;
  cae?: string;
  caeExpiry?: Date;
  observations: string[];
  errors: string[];
}> {
  const result = await afip.electronicBillingService.createVoucher(req);
  const detail = result.response?.FeDetResp?.FECAEDetResponse?.[0];
  const observations = extractMessages(detail?.Observaciones, 'Obs');
  const errors = extractMessages(result.response?.Errors, 'Err');
  // Resultado 'A' = aprobado (puede traer observaciones), 'R' = rechazado, 'P' = parcial.
  const approved = result.response?.FeCabResp?.Resultado === 'A' && Boolean(result.cae);

  return {
    approved,
    cae: approved ? result.cae : undefined,
    caeExpiry:
      approved && result.caeFchVto ? moment(result.caeFchVto, 'YYYYMMDD').toDate() : undefined,
    observations,
    errors,
  };
}

/**
 * Consulta un comprobante ya emitido (FECompConsultar). Devuelve null si no existe o no tiene CAE.
 * Incluye los datos que permiten reconocer un comprobante propio cuando se perdió la respuesta
 * de FECAESolicitar (tipo, documento del receptor, total y fecha).
 */
export async function getVoucherInfo(
  afip: Afip,
  number: number,
  ptoVta: number,
  cbteTipo: number,
): Promise<{
  cae: string;
  caeExpiry: Date;
  impTotal: number;
  docNro: number;
  docTipo: number;
  cbteTipo: number;
  cbteFch: string;
} | null> {
  const result = await afip.electronicBillingService.getVoucherInfo(number, ptoVta, cbteTipo);
  // afip.ts solo mapea a null el 602 lanzado; un 600/601/... llega como Errors con ResultGet vacío
  // y NO debe confundirse con "el comprobante no existe".
  if (!result) return null;
  if (assertOnlyNoResults(result.Errors, 'FECompConsultar')) return null;
  const data = result.ResultGet;
  if (!data || !data.CodAutorizacion) return null;
  // CbteTipo viene en la respuesta de WSFE aunque afip.ts no lo declare; si falta, es el consultado
  const reportedType = (data as { CbteTipo?: number | string }).CbteTipo;
  return {
    cae: String(data.CodAutorizacion),
    caeExpiry: moment(String(data.FchVto), 'YYYYMMDD').toDate(),
    impTotal: Number(data.ImpTotal),
    docNro: Number(data.DocNro),
    docTipo: Number(data.DocTipo),
    cbteTipo: reportedType !== undefined && reportedType !== null ? Number(reportedType) : cbteTipo,
    cbteFch: String(data.CbteFch),
  };
}

/** Prueba de conexión: autentica con el certificado de la empresa y consulta FEDummy. */
export async function checkArcaStatus(companyId: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const afip = await createArcaClient(companyId, 'wsfe');
    const dummy = (await afip.electronicBillingService.getServerStatus()).FEDummyResult;
    const ok = dummy?.AppServer === 'OK' && dummy?.DbServer === 'OK' && dummy?.AuthServer === 'OK';
    return {
      ok,
      detail: `AppServer: ${dummy?.AppServer}, DbServer: ${dummy?.DbServer}, AuthServer: ${dummy?.AuthServer}`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    logger.error('Error al verificar el estado de ARCA', { data: { companyId, error: message } });
    return { ok: false, detail: message };
  }
}

/**
 * Puntos de venta habilitados para web service (FEParamGetPtosVenta).
 * En homologación ARCA responde "Sin Resultados": se devuelve lista vacía.
 */
export async function getArcaSalesPoints(
  companyId: string,
): Promise<{ number: number; enabled: boolean }[]> {
  const afip = await createArcaClient(companyId, 'wsfe');
  try {
    const result = await afip.electronicBillingService.getSalesPoints();
    if (assertOnlyNoResults(result?.FEParamGetPtosVentaResult?.Errors, 'FEParamGetPtosVenta')) return [];
    const raw = result?.FEParamGetPtosVentaResult?.ResultGet?.PtoVenta ?? [];
    return raw.map((p) => {
      const blocked = String(p.Bloqueado).toUpperCase() === 'S';
      const deregistered = Boolean(p.FchBaja && p.FchBaja !== 'NULL');
      return { number: p.Nro, enabled: !blocked && !deregistered };
    });
  } catch (error) {
    if (error instanceof Error && /sin resultados/i.test(error.message)) return [];
    throw error;
  }
}

/** Infiere la condición frente al IVA a partir de la respuesta del padrón. */
function inferTaxCondition(persona: {
  datosMonotributo?: unknown;
  datosRegimenGeneral?: { impuesto?: Array<{ idImpuesto?: number }> };
}): CustomerTaxCondition {
  if (persona.datosMonotributo && Object.keys(persona.datosMonotributo as object).length > 0) {
    return 'MONOTRIBUTISTA';
  }
  const impuestos = persona.datosRegimenGeneral?.impuesto ?? [];
  if (impuestos.some((i) => i.idImpuesto === 30)) return 'RESPONSABLE_INSCRIPTO'; // 30 = IVA
  if (impuestos.some((i) => i.idImpuesto === 32)) return 'EXENTO'; // 32 = IVA exento
  return 'CONSUMIDOR_FINAL';
}

/** Consulta de padrón (constancia de inscripción) por CUIT: razón social, domicilio y condición IVA. */
export async function lookupTaxpayer(
  companyId: string,
  cuit: string,
): Promise<{
  found: boolean;
  data?: {
    cuit: string;
    legalName: string;
    taxCondition: CustomerTaxCondition;
    address?: string;
    city?: string;
    province?: string;
    zipCode?: string;
  };
  errorMessage?: string;
}> {
  const digits = cuit.replace(/\D/g, '');
  if (digits.length !== 11) {
    return { found: false, errorMessage: 'El CUIT debe tener 11 dígitos' };
  }

  try {
    const afip = await createArcaClient(companyId, 'ws_sr_constancia_inscripcion');
    const persona = await afip.registerInscriptionProofService.getTaxpayerDetails(Number(digits));
    const general = persona?.datosGenerales;

    if (!general) {
      const message = persona?.errorConstancia?.error ?? 'No se encontró información para ese CUIT';
      await logArcaRequest({
        companyId,
        service: 'ws_sr_padron',
        method: 'getPersona',
        request: { cuit: digits },
        response: { found: false },
        result: 'R',
        observations: message,
      });
      return { found: false, errorMessage: message };
    }

    const legalName =
      general.razonSocial && general.razonSocial.trim().length > 0
        ? general.razonSocial
        : [general.apellido, general.nombre].filter(Boolean).join(', ');
    const dom = general.domicilioFiscal;

    await logArcaRequest({
      companyId,
      service: 'ws_sr_padron',
      method: 'getPersona',
      request: { cuit: digits },
      response: { found: true },
      result: 'A',
    });

    return {
      found: true,
      data: {
        cuit: digits,
        legalName: legalName || 'Sin denominación',
        taxCondition: inferTaxCondition(persona),
        address: dom?.direccion || undefined,
        city: dom?.localidad || undefined,
        province: dom?.descripcionProvincia || undefined,
        zipCode: dom?.codPostal || undefined,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido de ARCA';
    logger.error('Error al consultar el padrón de ARCA', {
      data: { companyId, cuit: digits, error: message },
    });
    return { found: false, errorMessage: `Error de comunicación con ARCA: ${message}` };
  }
}

/**
 * Registra una llamada a ARCA en arca_requests. Usa el prisma GLOBAL (nunca un cliente de
 * transacción) para que el registro sobreviva a un rollback, y nunca tira: ante un error
 * lo loguea y sigue. `service` es 'WSFEv1' salvo que se indique otro (p. ej. 'ws_sr_padron').
 */
export async function logArcaRequest(entry: {
  companyId: string;
  invoiceId?: string;
  service?: string;
  method: string;
  request: object;
  response: object;
  cae?: string;
  result: 'A' | 'R';
  observations?: string;
}): Promise<void> {
  try {
    await prisma.arcaRequest.create({
      data: {
        companyId: entry.companyId,
        invoiceId: entry.invoiceId,
        service: entry.service ?? 'WSFEv1',
        method: entry.method,
        request: entry.request as Prisma.InputJsonObject,
        response: entry.response as Prisma.InputJsonObject,
        cae: entry.cae,
        result: entry.result,
        observations: entry.observations,
      },
    });
  } catch (error) {
    logger.error('No se pudo registrar la llamada a ARCA', {
      data: { companyId: entry.companyId, method: entry.method, error },
    });
  }
}
