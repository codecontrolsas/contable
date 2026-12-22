import 'server-only';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';

import { getActiveCompanyId } from '@/shared/lib/company';
import { getCurrentUserId } from '@/shared/lib/current-user';
import {
  DOCUMENT_AI_MESSAGES,
  DocumentAiError,
  loadDocumentAiSettings,
  readInvoice,
  resolveDocumentAiConfig,
  type DocumentAiAlternative,
  type ReadInvoice,
} from '@/shared/lib/document-ai';
import { detectFileKind, type FileKind } from '@/shared/lib/document-ai/prepare-file.server';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';
import { deleteFile, uploadFile } from '@/shared/lib/storage';
import { buildCommercialDocumentPath } from '@/shared/config/storage.config';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';

import { offerAlternative, parseAlternative, readUploadedFile } from './reading-input.server';
import type { OfferedAlternative } from './types';

const EXTENSIONS: Record<FileKind, string> = {
  pdf: 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export type DuplicateMatch = { id: string; fullNumber: string };

export type ReadDocumentResult =
  | { ok: true; data: { reading: ReadInvoice; companyTaxId: string | null; duplicate: DuplicateMatch | null } }
  | { ok: false; error: string; alternative: OfferedAlternative | null };

interface ReadDocumentParts {
  /** Cómo se nombra el comprobante en los mensajes de log (ej. "factura de venta"). */
  noun: string;
  /** Busca un comprobante ya cargado igual al leído. Si falla, la lectura se conserva. */
  findDuplicate: (reading: ReadInvoice, companyId: string) => Promise<DuplicateMatch | null>;
}

/**
 * Esqueleto común de la lectura con IA. El permiso lo verifica la action exportada ANTES de llamar.
 * FormData: `file` y, opcional, `alternative`. Nunca reintenta con otro modelo: lo ofrece.
 */
export async function readDocumentFile(formData: FormData, parts: ReadDocumentParts): Promise<ReadDocumentResult> {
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
      logger.error(`No se pudo cargar la empresa para leer la ${parts.noun}`, {
        data: { userId, companyId, error: describeError(error) },
      });
      return { ok: false, error: 'No se pudo preparar la lectura. Probá de nuevo.', alternative: null };
    }

    const settings = await loadDocumentAiSettings(companyId);
    const resolve = (chosen?: DocumentAiAlternative) => resolveDocumentAiConfig(settings, chosen);
    const config = resolve(alternative);
    const logContext = {
      userId,
      companyId,
      provider: config?.provider ?? null,
      model: config?.model ?? null,
      alternativeAuthorized: alternative ?? null,
    };

    if (!config) {
      logger.warn(`Lectura de ${parts.noun} con IA sin configuración`, { data: { ...logContext, result: 'NOT_CONFIGURED' } });
      return { ok: false, error: DOCUMENT_AI_MESSAGES.NOT_CONFIGURED, alternative: null };
    }

    let reading: ReadInvoice;
    try {
      reading = await readInvoice(buffer, config);
    } catch (error) {
      if (!(error instanceof DocumentAiError)) throw error;
      logger.warn(`Lectura de ${parts.noun} con IA fallida`, { data: { ...logContext, result: error.code } });
      return { ok: false, error: error.message, alternative: offerAlternative(error.code, alternative, resolve) };
    }

    let duplicate: DuplicateMatch | null = null;
    try {
      duplicate = await parts.findDuplicate(reading, companyId);
    } catch (error) {
      logger.error(`No se pudo buscar duplicados de la ${parts.noun} leída`, {
        data: { ...logContext, error: describeError(error) },
      });
    }

    logger.info(`${parts.noun[0].toUpperCase()}${parts.noun.slice(1)} leída con IA`, {
      data: { ...logContext, result: 'OK', duplicate: duplicate !== null },
    });
    return { ok: true, data: { reading, companyTaxId: company?.taxId ?? null, duplicate } };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserFacingError && !(error instanceof DocumentAiError)) {
      return { ok: false, error: error.message, alternative: null };
    }
    logger.error(`Error inesperado al leer la ${parts.noun} con IA`, {
      data: { alternativeAuthorized: alternative ?? null, error: describeError(error) },
    });
    return { ok: false, error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR, alternative: null };
  }
}

interface DraftDocument {
  id: string;
  fullNumber: string;
  documentKey: string | null;
  company: { name: string };
}

interface AttachDocumentParts {
  noun: string;
  documentType: 'facturas-compra' | 'facturas-venta';
  /** El borrador de la empresa activa, o null si no existe / no es de la empresa / ya no es borrador. */
  findDraft: (invoiceId: string, companyId: string) => Promise<DraftDocument | null>;
  /** Guarda el adjunto solo si sigue en borrador y sin archivo; devuelve las filas actualizadas. */
  saveAttachment: (
    invoiceId: string,
    companyId: string,
    uploaded: { url: string; key: string }
  ) => Promise<number>;
  revalidate: string[];
}

/**
 * Esqueleto común del adjunto del archivo original. El permiso lo verifica la action exportada
 * ANTES de llamar. El tipo se detecta por el contenido, no por lo que informe el cliente.
 */
export function attachDocumentFile(
  invoiceId: string,
  formData: FormData,
  parts: AttachDocumentParts
): Promise<ActionResult<null>> {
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

      const invoice = await parts.findDraft(invoiceId, companyId);
      if (!invoice) throw new UserFacingError('Factura no encontrada o ya no es un borrador');
      if (invoice.documentKey) throw new UserFacingError('La factura ya tiene un archivo adjunto');

      const folder = buildCommercialDocumentPath({
        companyName: invoice.company.name,
        documentType: parts.documentType,
        documentNumber: invoice.fullNumber,
        filename: 'factura',
      }).split('/').slice(0, -1).join('/'); // solo la carpeta: uploadFile arma el nombre único
      const uploaded = await uploadFile(buffer, `factura.${EXTENSIONS[kind]}`, {
        folder,
        contentType: kind === 'pdf' ? 'application/pdf' : kind,
      });

      try {
        const count = await parts.saveAttachment(invoice.id, companyId, uploaded);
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

      logger.info(`Archivo original adjuntado a ${parts.noun}`, {
        data: { userId, companyId, invoiceId: invoice.id },
      });
      for (const path of parts.revalidate) revalidatePath(path);
      return null;
    },
    'No se pudo adjuntar el archivo',
    (error) => logger.error(`Error al adjuntar archivo a ${parts.noun}`, { data: { invoiceId, error: describeError(error) } })
  );
}
