'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';

import { getActiveCompanyId } from '@/shared/lib/company';
import { getCurrentUserId } from '@/shared/lib/current-user';
import {
  DOCUMENT_AI_MESSAGES,
  DocumentAiError,
  MAX_DOCUMENT_BYTES,
  getDocumentAiConfig,
  readInvoice,
  type DocumentAiAlternative,
  type ReadInvoice,
} from '@/shared/lib/document-ai';
import { detectFileKind, type FileKind } from '@/shared/lib/document-ai/prepare-file.server';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { deleteFile, uploadFile } from '@/shared/lib/storage';
import { buildCommercialDocumentPath } from '@/shared/config/storage.config';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';

import type { OfferedAlternative, ReadPurchaseInvoiceResult } from './reading.types';

const ALTERNATIVES: readonly DocumentAiAlternative[] = ['anthropic', 'anthropic-backup'];
const ALTERNATIVE_LABELS: Record<DocumentAiAlternative, string> = {
  anthropic: 'Claude',
  'anthropic-backup': 'Claude Opus 4.8',
};
const EXTENSIONS: Record<FileKind, string> = {
  pdf: 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Para los logs: solo el nombre del error y, en los de Prisma, su código; nunca el objeto (puede traer datos leídos). */
function describeError(error: unknown): { name: string; code?: string } {
  const name = error instanceof Error ? error.name : typeof error;
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  return typeof code === 'string' ? { name, code } : { name };
}

/** Valida el campo `file` del FormData (viene del cliente). */
function readUploadedFile(formData: FormData): File {
  const file = formData.get('file');
  if (!(file instanceof File)) throw new UserFacingError('No se recibió ningún archivo');
  if (file.size <= 0) throw new UserFacingError('El archivo está vacío');
  if (file.size > MAX_DOCUMENT_BYTES) throw new UserFacingError(DOCUMENT_AI_MESSAGES.FILE_TOO_LARGE);
  return file;
}

/** `alternative` ausente = proveedor configurado; cualquier otro valor distinto de los dos conocidos se rechaza. */
function parseAlternative(formData: FormData): DocumentAiAlternative | undefined {
  const raw = formData.get('alternative');
  if (raw === null) return undefined;
  const alternative = ALTERNATIVES.find((candidate) => candidate === raw);
  if (!alternative) throw new UserFacingError('La opción de lectura no es válida');
  return alternative;
}

/**
 * Qué alternativa se le ofrece al usuario tras un fallo. Solo se ofrece (nunca se usa sola) y
 * únicamente con clave de Claude configurada.
 */
function offerAlternative(
  code: DocumentAiError['code'],
  alternative: DocumentAiAlternative | undefined
): OfferedAlternative | null {
  const used = getDocumentAiConfig(alternative);
  if (!used) return null;

  let offered: DocumentAiAlternative | null = null;
  if (code === 'SCANNED_PDF' && used.provider !== 'anthropic') offered = 'anthropic';
  if (code === 'REFUSED') {
    const backup = getDocumentAiConfig('anthropic-backup');
    if (backup && !(backup.provider === used.provider && backup.model === used.model)) {
      offered = 'anthropic-backup';
    }
  }
  if (!offered || !getDocumentAiConfig(offered)) return null;
  return { id: offered, label: ALTERNATIVE_LABELS[offered] };
}

/** Busca una factura ya cargada con el mismo CUIT del emisor, tipo y número, en la empresa activa. */
async function findDuplicate(
  companyId: string,
  reading: ReadInvoice
): Promise<{ id: string; fullNumber: string } | null> {
  const { voucherType, pointOfSale, number } = reading;
  const issuerTaxId = reading.issuer.taxId?.replace(/\D/g, '') ?? '';
  if (!voucherType || !pointOfSale || !number || !issuerTaxId) return null;

  // Los CUIT guardados pueden tener guiones: se acota por tipo y número y se compara solo con dígitos.
  const candidates = await prisma.purchaseInvoice.findMany({
    where: { companyId, voucherType, fullNumber: `${pointOfSale}-${number}` },
    select: { id: true, fullNumber: true, supplier: { select: { taxId: true } } },
    take: 50,
  });
  const match = candidates.find((invoice) => invoice.supplier.taxId.replace(/\D/g, '') === issuerTaxId);
  return match ? { id: match.id, fullNumber: match.fullNumber } : null;
}

/**
 * Lee una factura de compra con IA. FormData: `file` y, opcional, `alternative` (solo si el usuario
 * lo autorizó en pantalla). Nunca reintenta con otro modelo: ofrece la alternativa en la respuesta.
 */
export async function readPurchaseInvoiceFile(formData: FormData): Promise<ReadPurchaseInvoiceResult> {
  await checkPermission('commercial.purchases', 'create', { redirect: true });

  let alternative: DocumentAiAlternative | undefined;
  try {
    const companyId = await getActiveCompanyId();
    if (!companyId) throw new UserFacingError('No hay empresa activa');
    const userId = await getCurrentUserId();
    if (!userId) throw new UserFacingError('Tu sesión expiró. Volvé a ingresar.');

    const file = readUploadedFile(formData);
    alternative = parseAlternative(formData);
    const buffer = Buffer.from(await file.arrayBuffer());

    // Antes de gastar en la lectura: si la base falla, no se lee.
    let company: { taxId: string | null } | null;
    try {
      company = await prisma.company.findUnique({ where: { id: companyId }, select: { taxId: true } });
    } catch (error) {
      unstable_rethrow(error);
      logger.error('No se pudo cargar la empresa para leer la factura', {
        data: { userId, companyId, error: describeError(error) },
      });
      return { ok: false, error: 'No se pudo preparar la lectura. Probá de nuevo.', alternative: null };
    }

    const config = getDocumentAiConfig(alternative);
    const logContext = {
      userId,
      companyId,
      provider: config?.provider ?? null,
      model: config?.model ?? null,
      alternativeAuthorized: alternative ?? null,
    };

    let reading: ReadInvoice;
    try {
      reading = await readInvoice(buffer, alternative);
    } catch (error) {
      if (!(error instanceof DocumentAiError)) throw error;
      logger.warn('Lectura de factura con IA fallida', { data: { ...logContext, result: error.code } });
      return { ok: false, error: error.message, alternative: offerAlternative(error.code, alternative) };
    }

    let duplicate: { id: string; fullNumber: string } | null = null;
    try {
      duplicate = await findDuplicate(companyId, reading);
    } catch (error) {
      logger.error('No se pudo buscar duplicados de la factura leída', { data: { ...logContext, error: describeError(error) } });
    }

    logger.info('Factura leída con IA', {
      data: { ...logContext, result: 'OK', duplicate: duplicate !== null },
    });
    return { ok: true, data: { reading, companyTaxId: company?.taxId ?? null, duplicate } };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserFacingError && !(error instanceof DocumentAiError)) {
      return { ok: false, error: error.message, alternative: null };
    }
    logger.error('Error inesperado al leer la factura con IA', {
      data: { alternativeAuthorized: alternative ?? null, error: describeError(error) },
    });
    return { ok: false, error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR, alternative: null };
  }
}

/**
 * Adjunta el archivo original a una factura de compra en borrador de la empresa activa.
 * FormData: `file`. El tipo se detecta por el contenido, no por lo que informe el cliente.
 */
export async function attachPurchaseInvoiceFile(
  invoiceId: string,
  formData: FormData
): Promise<ActionResult<null>> {
  await checkPermission('commercial.purchases', 'create', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await getActiveCompanyId();
      if (!companyId) throw new UserFacingError('No hay empresa activa');
      const userId = await getCurrentUserId();
      if (!userId) throw new UserFacingError('Tu sesión expiró. Volvé a ingresar.');

      const file = readUploadedFile(formData);
      const buffer = Buffer.from(await file.arrayBuffer());
      const kind = detectFileKind(buffer);
      if (!kind) throw new UserFacingError(DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE);

      const invoice = await prisma.purchaseInvoice.findFirst({
        where: { id: invoiceId, companyId, status: 'DRAFT' },
        select: { id: true, fullNumber: true, documentKey: true, company: { select: { name: true } } },
      });
      if (!invoice) throw new UserFacingError('Factura no encontrada o ya no es un borrador');
      if (invoice.documentKey) throw new UserFacingError('La factura ya tiene un archivo adjunto');

      const folder = buildCommercialDocumentPath({
        companyName: invoice.company.name,
        documentType: 'facturas-compra',
        documentNumber: invoice.fullNumber,
        filename: 'factura',
      }).split('/').slice(0, -1).join('/'); // solo la carpeta: uploadFile arma el nombre único
      const uploaded = await uploadFile(buffer, `factura.${EXTENSIONS[kind]}`, {
        folder,
        contentType: kind === 'pdf' ? 'application/pdf' : kind,
      });

      try {
        const { count } = await prisma.purchaseInvoice.updateMany({
          where: { id: invoice.id, companyId, status: 'DRAFT', documentKey: null },
          data: { documentUrl: uploaded.url, documentKey: uploaded.key },
        });
        if (count === 0) throw new UserFacingError('La factura cambió y no se pudo adjuntar el archivo');
      } catch (error) {
        try {
          await deleteFile(uploaded.key);
        } catch (deleteError) {
          logger.warn('No se pudo borrar el archivo subido tras fallar la actualización', {
            data: { invoiceId: invoice.id, error: describeError(deleteError) },
          });
        }
        throw error;
      }

      logger.info('Archivo original adjuntado a factura de compra', {
        data: { userId, companyId, invoiceId: invoice.id },
      });
      revalidatePath('/dashboard/commercial/invoices');
      revalidatePath('/dashboard/commercial/purchases');
      revalidatePath('/dashboard/commercial/treasury/receipts');
      revalidatePath('/dashboard/commercial/treasury/payment-orders');
      return null;
    },
    'No se pudo adjuntar el archivo',
    (error) => logger.error('Error al adjuntar archivo a factura de compra', { data: { invoiceId, error: describeError(error) } })
  );
}
