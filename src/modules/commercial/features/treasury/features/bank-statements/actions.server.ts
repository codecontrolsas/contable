'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';

import { offerAlternative, readUploadedFile } from '@/modules/commercial/shared/document-reading/reading-input.server';
import type { ReadDocumentResult } from '@/modules/commercial/shared/document-reading/types';
import { isS3Provider } from '@/shared/config/storage.config';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCurrentUserId } from '@/shared/lib/current-user';
import {
  countDocumentPages,
  DOCUMENT_AI_MESSAGES,
  DocumentAiError,
  loadDocumentAiSettings,
  MAX_STATEMENT_PAGES,
  readStatementPage,
  resolveDocumentAiConfig,
  type DocumentAiAlternative,
  type ReadStatementPage,
} from '@/shared/lib/document-ai';
import { modelReadsImages } from '@/shared/lib/document-ai/models';
import { detectFileKind, type FileKind } from '@/shared/lib/document-ai/prepare-file.server';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { readLocalFile, readS3File, uploadFile } from '@/shared/lib/storage';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';

import { applyStatementForCompany, type AppliedStatement } from './apply.server';
import { buildStatementReview, type StatementReview } from './review.server';
import { isStatementKey, statementFolder } from './statement-file.server';
import {
  firstIssueMessage,
  readStatementPageInputSchema,
  type ApplyStatementInput,
  type ReadStatementPageInput,
  type StatementReviewInput,
} from './validators';

const MODULE = 'commercial.treasury.bank-accounts';

const EXTENSIONS: Record<FileKind, string> = {
  pdf: 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

async function requireSession(): Promise<{ companyId: string; userId: string }> {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new UserFacingError('No hay empresa activa');
  const userId = await getCurrentUserId();
  if (!userId) throw new UserFacingError('Tu sesión expiró. Volvé a ingresar.');
  return { companyId, userId };
}

/** Cuenta activa de la empresa, con lo necesario para armar la carpeta de sus resúmenes. */
function findStatementAccount(companyId: string, bankAccountId: string) {
  return prisma.bankAccount.findFirst({
    where: { id: bankAccountId, companyId, status: 'ACTIVE' },
    select: { id: true, accountNumber: true, company: { select: { name: true } } },
  });
}

/** El archivo subido, o null si ya no está. */
async function readStoredFile(key: string): Promise<Buffer | null> {
  try {
    return isS3Provider() ? await readS3File(key) : await readLocalFile(key);
  } catch (error) {
    logger.warn('No se pudo leer el archivo del resumen bancario', { data: { key, error: describeError(error) } });
    return null;
  }
}

/**
 * Sube el resumen (PDF o imagen) a la carpeta de la cuenta y cuenta sus hojas. FormData:
 * `bankAccountId` y `file`. No lee nada: cada hoja se pide después con readStatementPageAction.
 */
export async function startStatementReading(
  formData: FormData
): Promise<ActionResult<{ uploadKey: string; pages: number; fileName: string }>> {
  await checkPermission(MODULE, 'create', { redirect: true });

  return toActionResult(
    async () => {
      const { companyId, userId } = await requireSession();
      const bankAccountId = formData.get('bankAccountId');
      if (typeof bankAccountId !== 'string' || !bankAccountId) throw new UserFacingError('Falta la cuenta bancaria');
      const file = readUploadedFile(formData);

      const account = await findStatementAccount(companyId, bankAccountId);
      if (!account) throw new UserFacingError('Cuenta bancaria no encontrada o inactiva');

      // Sin IA configurada no tiene sentido guardar el archivo.
      const config = resolveDocumentAiConfig(await loadDocumentAiSettings(companyId));
      if (!config) throw new UserFacingError(DOCUMENT_AI_MESSAGES.NOT_CONFIGURED);

      const buffer = Buffer.from(await file.arrayBuffer());
      const kind = detectFileKind(buffer);
      if (!kind) throw new UserFacingError(DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE);
      // Foto con un modelo que no lee imágenes: cortar antes de subir, no dejar un archivo huérfano.
      if (kind !== 'pdf' && !modelReadsImages(config.provider, config.model)) {
        throw new DocumentAiError('MODEL_NO_IMAGES');
      }
      const pages = await countDocumentPages(buffer);
      if (pages > MAX_STATEMENT_PAGES) {
        throw new UserFacingError(`El resumen tiene ${pages} hojas; el máximo es ${MAX_STATEMENT_PAGES}.`);
      }

      const uploaded = await uploadFile(buffer, `resumen.${EXTENSIONS[kind]}`, {
        folder: statementFolder(account.company.name, account.accountNumber),
        contentType: kind === 'pdf' ? 'application/pdf' : kind,
      });

      logger.info('Resumen bancario subido para leer con IA', {
        data: { userId, companyId, bankAccountId, pages, provider: config.provider, model: config.model },
      });
      return { uploadKey: uploaded.key, pages, fileName: file.name };
    },
    'No se pudo subir el resumen',
    (error) => logger.error('Error al subir el resumen bancario', { data: { error: describeError(error) } })
  );
}

/**
 * Lee una hoja (`pageIndex` desde 0) del resumen ya subido con la IA de la empresa. Nunca cambia de
 * modelo solo: si falla, ofrece la alternativa y la usa únicamente si el pedido trae `alternative`.
 */
export async function readStatementPageAction(
  input: ReadStatementPageInput
): Promise<ReadDocumentResult<ReadStatementPage>> {
  await checkPermission(MODULE, 'create', { redirect: true });

  const fail = (error: string) => ({ ok: false as const, error, alternative: null });
  let alternative: DocumentAiAlternative | undefined;
  try {
    const { companyId, userId } = await requireSession();
    const parsed = readStatementPageInputSchema.safeParse(input);
    if (!parsed.success) return fail(firstIssueMessage(parsed.error));
    const { bankAccountId, uploadKey, pageIndex, totalPages } = parsed.data;
    alternative = parsed.data.alternative;

    const account = await findStatementAccount(companyId, bankAccountId);
    if (!account) return fail('Cuenta bancaria no encontrada o inactiva');
    if (!isStatementKey(uploadKey, statementFolder(account.company.name, account.accountNumber))) {
      logger.warn('Pedido de lectura con un archivo ajeno a la cuenta', { data: { userId, companyId, bankAccountId } });
      return fail('El archivo del resumen no es de esta cuenta. Volvé a subirlo.');
    }

    const settings = await loadDocumentAiSettings(companyId);
    const resolve = (chosen?: DocumentAiAlternative) => resolveDocumentAiConfig(settings, chosen);
    const config = resolve(alternative);
    const logContext = {
      userId,
      companyId,
      bankAccountId,
      page: pageIndex + 1,
      totalPages,
      provider: config?.provider ?? null,
      model: config?.model ?? null,
      alternativeAuthorized: alternative ?? null,
    };
    if (!config) {
      logger.warn('Lectura de resumen bancario con IA sin configuración', {
        data: { ...logContext, result: 'NOT_CONFIGURED' },
      });
      return fail(DOCUMENT_AI_MESSAGES.NOT_CONFIGURED);
    }

    const file = await readStoredFile(uploadKey);
    if (!file) return fail('No se pudo abrir el archivo del resumen. Volvé a subirlo.');

    let page: ReadStatementPage;
    try {
      page = await readStatementPage(file, { index: pageIndex, total: totalPages }, config);
    } catch (error) {
      if (!(error instanceof DocumentAiError)) throw error;
      logger.warn('Lectura de hoja del resumen bancario con IA fallida', { data: { ...logContext, result: error.code } });
      return { ok: false, error: error.message, alternative: offerAlternative(error.code, alternative, resolve) };
    }

    logger.info('Hoja del resumen bancario leída con IA', {
      data: { ...logContext, result: 'OK', rows: page.rows.length },
    });
    return { ok: true, data: page };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserFacingError && !(error instanceof DocumentAiError)) return fail(error.message);
    logger.error('Error inesperado al leer una hoja del resumen bancario con IA', {
      data: { alternativeAuthorized: alternative ?? null, error: describeError(error) },
    });
    return fail(DOCUMENT_AI_MESSAGES.PROVIDER_ERROR);
  }
}

/** Une las hojas leídas, controla el saldo, cruza contra la cuenta y sugiere destino de cada renglón. */
export async function getStatementReview(input: StatementReviewInput): Promise<ActionResult<StatementReview>> {
  await checkPermission(MODULE, 'create', { redirect: true });

  return toActionResult(
    async () => {
      const { companyId } = await requireSession();
      return buildStatementReview(companyId, input);
    },
    'No se pudo armar la revisión del resumen',
    (error) => logger.error('Error al armar la revisión del resumen bancario', { data: { error: describeError(error) } })
  );
}

/** Aplica el resumen revisado, todo o nada. */
export async function applyStatement(input: ApplyStatementInput): Promise<ActionResult<AppliedStatement>> {
  await checkPermission(MODULE, 'create', { redirect: true });
  await checkPermission(MODULE, 'update', { redirect: true });

  return toActionResult(
    async () => {
      const session = await requireSession();
      const applied = await applyStatementForCompany(session, input);
      revalidatePath('/dashboard/commercial/treasury/bank-accounts');
      revalidatePath(`/dashboard/commercial/treasury/bank-accounts/${input.bankAccountId}`);
      return applied;
    },
    'No se pudo aplicar el resumen',
    (error) =>
      logger.error('Error al aplicar el resumen bancario', {
        data: { bankAccountId: input.bankAccountId, error: describeError(error) },
      })
  );
}
