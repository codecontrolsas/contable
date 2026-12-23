'use server';

import moment from 'moment';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { getActiveCompanyId } from '@/shared/lib/company';
import { normalizeCuit } from '@/shared/utils/cuit';
import { type ActionResult, UserFacingError, toActionResult } from '@/shared/utils/action-result';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import {
  assertKeyMatchesCertificate,
  generateKeyAndCsr,
  parseCertificate,
} from '@/shared/lib/arca/certificates';
import { decryptSecret, encryptSecret } from '@/shared/lib/arca/crypto';
import {
  checkArcaStatus,
  getArcaSalesPoints,
  logArcaRequest,
} from '@/shared/lib/arca/service.server';

import { ARCA_INVALID_CUIT_MESSAGE, ARCA_PEM_MAX_CHARS } from './constants';

const ARCA_PATH = '/dashboard/commercial/arca';

const environmentSchema = z.enum(['HOMOLOGACION', 'PRODUCCION']);
const aliasSchema = z
  .string()
  .trim()
  .min(3, 'El alias debe tener al menos 3 caracteres')
  .max(60, 'El alias no puede superar los 60 caracteres')
  .regex(/^[A-Za-z0-9 _-]+$/, 'El alias solo admite letras, números, espacios, guiones y guion bajo');
const pemSchema = z
  .string()
  .trim()
  .min(1, 'Pegá o subí el contenido del archivo')
  .max(ARCA_PEM_MAX_CHARS, 'El archivo es demasiado grande para ser un certificado o una clave');

/** Valida con Zod y, si falla, tira el primer mensaje (no el JSON con todos los errores). */
function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new UserFacingError(result.error.issues[0]?.message ?? 'Datos inválidos');
  return result.data;
}

/** Un certificado vencido no sirve para autenticarse en ARCA: se rechaza al cargarlo. */
function assertNotExpired(validTo: Date) {
  if (moment(validTo).isBefore(moment())) throw new UserFacingError('El certificado está vencido');
}

export type ArcaEnvironment = z.infer<typeof environmentSchema>;
export type ArcaCredentialStatus = 'PENDING_CERT' | 'READY' | 'EXPIRED';

/** Borra los tickets de acceso cacheados: tras cambiar el certificado dejan de ser válidos. */
const CLEARED_TICKETS = {
  token: null,
  sign: null,
  tokenExpiry: null,
  padronToken: null,
  padronSign: null,
  padronTokenExpiry: null,
} as const;

/** Cifra un secreto como Uint8Array<ArrayBuffer>, el tipo que acepta Prisma para columnas Bytes. */
const seal = (plain: string): Uint8Array<ArrayBuffer> => new Uint8Array(encryptSecret(plain));

async function requireCompanyId(): Promise<string> {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new UserFacingError('No hay empresa activa');
  return companyId;
}

/**
 * CUIT de la empresa en 11 dígitos. ARCA rechaza un CUIT sin dígito verificador o con uno
 * incorrecto, así que se frena acá con un mensaje claro en vez de mandar un CSR inservible.
 */
function requireCompanyCuit(taxId: string | null | undefined): string {
  const cuit = normalizeCuit(taxId ?? '');
  if (!cuit) throw new UserFacingError(ARCA_INVALID_CUIT_MESSAGE);
  return cuit;
}

/** Errores de la acción: los de negocio llegan tal cual; los inesperados se registran y se reemplazan. */
function runAction<T>(fn: () => Promise<T>, fallback: string, action: string): Promise<ActionResult<T>> {
  return toActionResult(fn, fallback, (error) =>
    logger.error(`Error en la acción de ARCA ${action}`, { data: { error } })
  );
}

function digitsOnly(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

function statusOf(certificate: unknown, expiresAt: Date | null): ArcaCredentialStatus {
  if (!certificate) return 'PENDING_CERT';
  if (expiresAt && moment(expiresAt).isBefore(moment())) return 'EXPIRED';
  return 'READY';
}

/** Credenciales de la empresa (sin certificado ni clave) y los últimos 50 pedidos a ARCA. */
export async function getArcaSettings() {
  await checkPermission('commercial.arca', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  const [credentials, recentRequests, company] = await Promise.all([
    prisma.arcaCredential.findMany({
      where: { companyId },
      orderBy: { environment: 'asc' },
      select: {
        id: true,
        environment: true,
        cuit: true,
        alias: true,
        isActive: true,
        certificate: true,
        certificateExpiresAt: true,
        tokenExpiry: true,
      },
    }),
    prisma.arcaRequest.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        createdAt: true,
        service: true,
        method: true,
        cae: true,
        result: true,
        observations: true,
      },
    }),
    prisma.company.findUnique({ where: { id: companyId }, select: { taxId: true } }),
  ]);

  return {
    companyId,
    companyCuit: digitsOnly(company?.taxId),
    companyCuitValid: normalizeCuit(company?.taxId ?? '') !== null,
    credentials: credentials.map((c) => ({
      id: c.id,
      environment: c.environment as ArcaEnvironment,
      cuit: c.cuit,
      alias: c.alias,
      isActive: c.isActive,
      status: statusOf(c.certificate, c.certificateExpiresAt),
      certificateExpiresAt: c.certificateExpiresAt,
      hasValidToken: Boolean(c.tokenExpiry && moment(c.tokenExpiry).isAfter(moment())),
    })),
    recentRequests,
  };
}

export type ArcaSettingsData = Awaited<ReturnType<typeof getArcaSettings>>;
export type ArcaCredentialRow = ArcaSettingsData['credentials'][number];
export type ArcaRequestRow = ArcaSettingsData['recentRequests'][number];

/** Genera clave + CSR para el CUIT de la empresa. La clave queda cifrada; solo el CSR sale al cliente. */
export async function generateArcaCsr(input: {
  environment: ArcaEnvironment;
  alias: string;
}): Promise<ActionResult<{ credentialId: string; csrPem: string }>> {
  return runAction(() => generateCsr(input), 'No se pudo generar la solicitud del certificado', 'generateArcaCsr');
}

async function generateCsr(input: {
  environment: ArcaEnvironment;
  alias: string;
}): Promise<{ credentialId: string; csrPem: string }> {
  await checkPermission('commercial.arca', 'create', { redirect: true });
  const companyId = await requireCompanyId();
  const data = parseInput(z.object({ environment: environmentSchema, alias: aliasSchema }), input);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { name: true, taxId: true },
  });
  const cuit = requireCompanyCuit(company?.taxId);

  const { keyPem, csrPem } = generateKeyAndCsr({
    cuit,
    companyName: company?.name ?? '',
    alias: data.alias,
  });

  const fields = {
    cuit,
    alias: data.alias,
    privateKey: seal(keyPem),
    certificate: null,
    certificateExpiresAt: null,
    isActive: false,
    ...CLEARED_TICKETS,
  };
  const credential = await prisma.arcaCredential.upsert({
    where: { companyId_environment: { companyId, environment: data.environment } },
    create: { companyId, environment: data.environment, ...fields },
    update: fields,
    select: { id: true },
  });

  revalidatePath(ARCA_PATH);
  return { credentialId: credential.id, csrPem };
}

/** Carga el .crt emitido por ARCA para una credencial con CSR pendiente (o lo reemplaza). */
export async function uploadArcaCertificate(input: {
  credentialId: string;
  certificatePem: string;
}): Promise<ActionResult<void>> {
  return runAction(() => uploadCertificate(input), 'No se pudo cargar el certificado', 'uploadArcaCertificate');
}

async function uploadCertificate(input: { credentialId: string; certificatePem: string }): Promise<void> {
  await checkPermission('commercial.arca', 'update', { redirect: true });
  const companyId = await requireCompanyId();
  const certificatePem = parseInput(pemSchema, input.certificatePem);

  const credential = await prisma.arcaCredential.findFirst({
    where: { id: input.credentialId, companyId },
    select: { id: true, cuit: true, privateKey: true },
  });
  if (!credential) throw new UserFacingError('Credencial no encontrada');

  const parsed = parseCertificate(certificatePem);
  assertNotExpired(parsed.validTo);
  if (parsed.cuit !== credential.cuit) {
    throw new UserFacingError(
      `El certificado es del CUIT ${parsed.cuit} y la credencial es del CUIT ${credential.cuit}`
    );
  }
  assertKeyMatchesCertificate(certificatePem, decryptSecret(credential.privateKey).toString('utf8'));

  await prisma.arcaCredential.update({
    where: { id: credential.id },
    data: {
      certificate: seal(certificatePem),
      certificateExpiresAt: parsed.validTo,
      ...CLEARED_TICKETS,
    },
  });
  revalidatePath(ARCA_PATH);
}

/** Importa un certificado y su clave privada ya existentes (generados fuera del sistema). */
export async function importArcaKeyPair(input: {
  environment: ArcaEnvironment;
  certificatePem: string;
  privateKeyPem: string;
}): Promise<ActionResult<{ credentialId: string }>> {
  return runAction(() => importKeyPair(input), 'No se pudo importar el certificado y la clave', 'importArcaKeyPair');
}

async function importKeyPair(input: {
  environment: ArcaEnvironment;
  certificatePem: string;
  privateKeyPem: string;
}): Promise<{ credentialId: string }> {
  await checkPermission('commercial.arca', 'create', { redirect: true });
  const companyId = await requireCompanyId();
  const data = parseInput(
    z.object({ environment: environmentSchema, certificatePem: pemSchema, privateKeyPem: pemSchema }),
    input,
  );

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { taxId: true },
  });
  const cuit = requireCompanyCuit(company?.taxId);

  const parsed = parseCertificate(data.certificatePem);
  assertNotExpired(parsed.validTo);
  if (parsed.cuit !== cuit) {
    throw new UserFacingError(`El certificado es del CUIT ${parsed.cuit} y la empresa tiene CUIT ${cuit}`);
  }
  assertKeyMatchesCertificate(data.certificatePem, data.privateKeyPem);

  const fields = {
    cuit,
    privateKey: seal(data.privateKeyPem),
    certificate: seal(data.certificatePem),
    certificateExpiresAt: parsed.validTo,
    ...CLEARED_TICKETS,
  };
  const credential = await prisma.arcaCredential.upsert({
    where: { companyId_environment: { companyId, environment: data.environment } },
    create: { companyId, environment: data.environment, isActive: false, ...fields },
    update: fields,
    select: { id: true },
  });

  revalidatePath(ARCA_PATH);
  return { credentialId: credential.id };
}

/** Deja activa solo esta credencial (apaga las demás de la empresa en la misma transacción). */
export async function activateArcaCredential(id: string): Promise<ActionResult<void>> {
  return runAction(() => activateCredential(id), 'No se pudo activar la credencial', 'activateArcaCredential');
}

async function activateCredential(id: string): Promise<void> {
  await checkPermission('commercial.arca', 'update', { redirect: true });
  const companyId = await requireCompanyId();

  const credential = await prisma.arcaCredential.findFirst({
    where: { id, companyId },
    select: { id: true, certificate: true, certificateExpiresAt: true },
  });
  if (!credential) throw new UserFacingError('Credencial no encontrada');
  if (!credential.certificate) throw new UserFacingError('La credencial todavía no tiene certificado');
  if (credential.certificateExpiresAt && moment(credential.certificateExpiresAt).isBefore(moment())) {
    throw new UserFacingError('El certificado está vencido: cargá uno nuevo antes de activar la credencial');
  }

  await prisma.$transaction(async (tx) => {
    await tx.arcaCredential.updateMany({
      where: { companyId, isActive: true },
      data: { isActive: false },
    });
    await tx.arcaCredential.update({ where: { id }, data: { isActive: true } });
  });
  revalidatePath(ARCA_PATH);
}

export async function deleteArcaCredential(id: string): Promise<ActionResult<void>> {
  return runAction(() => deleteCredential(id), 'No se pudo eliminar la credencial', 'deleteArcaCredential');
}

async function deleteCredential(id: string): Promise<void> {
  await checkPermission('commercial.arca', 'delete', { redirect: true });
  const companyId = await requireCompanyId();

  const credential = await prisma.arcaCredential.findFirst({
    where: { id, companyId },
    select: { id: true },
  });
  if (!credential) throw new UserFacingError('Credencial no encontrada');

  await prisma.arcaCredential.deleteMany({ where: { id, companyId } });
  revalidatePath(ARCA_PATH);
}

/** Prueba la credencial activa: FEDummy y puntos de venta habilitados para web service. */
export async function testArcaConnection(): Promise<{
  ok: boolean;
  detail: string;
  salesPoints: { number: number; enabled: boolean }[];
}> {
  await checkPermission('commercial.arca', 'update', { redirect: true });
  const companyId = await requireCompanyId();

  const status = await checkArcaStatus(companyId);
  let salesPoints: { number: number; enabled: boolean }[] = [];
  let detail = status.detail;
  let ok = status.ok;

  if (status.ok) {
    try {
      salesPoints = await getArcaSalesPoints(companyId);
    } catch (error) {
      ok = false;
      detail = `Conectó, pero no se pudieron leer los puntos de venta: ${
        error instanceof Error ? error.message : 'error desconocido'
      }`;
      logger.error('Error al consultar los puntos de venta de ARCA', { data: { companyId, error } });
    }
  }

  await logArcaRequest({
    companyId,
    method: 'testConnection',
    request: {},
    response: { ok, detail, salesPoints },
    result: ok ? 'A' : 'R',
    observations: ok ? undefined : detail.slice(0, 500),
  });
  revalidatePath(ARCA_PATH);
  return { ok, detail, salesPoints };
}
