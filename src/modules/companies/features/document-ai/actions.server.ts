'use server';

import { revalidatePath } from 'next/cache';

import { getActiveCompanyId } from '@/shared/lib/company';
import {
  CREDENTIAL_ENCRYPTION_MISSING,
  encryptCredential,
  isCredentialEncryptionReady,
} from '@/shared/lib/crypto/credentials.server';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { loadDocumentAiSettings } from '@/shared/lib/document-ai/company-config.server';
import { testDocumentAiConnection } from '@/shared/lib/document-ai/connection.server';
import { DEFAULT_DOCUMENT_AI_MODEL, DOCUMENT_AI_PROVIDER_LABELS } from '@/shared/lib/document-ai/models';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';

import {
  documentAiSettingsSchema,
  type DocumentAiSettingsInput,
  type DocumentAiSettingsView,
} from './validators';

const PATHS = [
  '/dashboard/company/document-ai',
  '/dashboard/commercial/invoices',
  '/dashboard/commercial/purchases',
];

function parseInput(input: unknown): DocumentAiSettingsInput {
  const parsed = documentAiSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new UserFacingError(parsed.error.issues[0]?.message ?? 'Datos inválidos');
  }
  return parsed.data;
}

export async function getDocumentAiSettings(): Promise<DocumentAiSettingsView> {
  await checkPermission('company.general.users', 'view', { redirect: true });
  const companyId = (await getActiveCompanyId())!;

  const [row, stored] = await Promise.all([
    prisma.companyDocumentAiSettings.findUnique({
      where: { companyId },
      select: {
        provider: true,
        model: true,
        anthropicKey: true,
        anthropicKeyLast4: true,
        minimaxKey: true,
        minimaxKeyLast4: true,
      },
    }),
    loadDocumentAiSettings(companyId),
  ]);

  return {
    provider: row?.provider ?? 'anthropic',
    model: row?.model ?? DEFAULT_DOCUMENT_AI_MODEL.anthropic,
    anthropicKeyLast4: row?.anthropicKey ? row.anthropicKeyLast4 : null,
    minimaxKeyLast4: row?.minimaxKey ? row.minimaxKeyLast4 : null,
    anthropicKeyUnreadable: Boolean(row?.anthropicKey) && !stored?.anthropicKey,
    minimaxKeyUnreadable: Boolean(row?.minimaxKey) && !stored?.minimaxKey,
    encryptionReady: isCredentialEncryptionReady(),
  };
}

export async function saveDocumentAiSettings(input: unknown): Promise<ActionResult<null>> {
  await checkPermission('company.general.users', 'update', { redirect: true });
  const companyId = (await getActiveCompanyId())!;
  const userId = await getCurrentUserId();

  return toActionResult(
    async () => {
      const data = parseInput(input);
      if (!isCredentialEncryptionReady()) throw new UserFacingError(CREDENTIAL_ENCRYPTION_MISSING);

      const stored = await loadDocumentAiSettings(companyId);
      const keepAnthropic = !data.clearAnthropicKey && Boolean(data.anthropicKey ?? stored?.anthropicKey);
      const keepMinimax = !data.clearMinimaxKey && Boolean(data.minimaxKey ?? stored?.minimaxKey);
      const activeHasKey = data.provider === 'anthropic' ? keepAnthropic : keepMinimax;
      if (!activeHasKey) {
        throw new UserFacingError(`Para usar ${DOCUMENT_AI_PROVIDER_LABELS[data.provider]} cargá su clave`);
      }

      const keyChanges: Record<string, Uint8Array<ArrayBuffer> | string | null> = {};
      if (data.anthropicKey) {
        keyChanges.anthropicKey = new Uint8Array(encryptCredential(Buffer.from(data.anthropicKey, 'utf8')));
        keyChanges.anthropicKeyLast4 = data.anthropicKey.slice(-4);
      } else if (data.clearAnthropicKey) {
        keyChanges.anthropicKey = null;
        keyChanges.anthropicKeyLast4 = null;
      }
      if (data.minimaxKey) {
        keyChanges.minimaxKey = new Uint8Array(encryptCredential(Buffer.from(data.minimaxKey, 'utf8')));
        keyChanges.minimaxKeyLast4 = data.minimaxKey.slice(-4);
      } else if (data.clearMinimaxKey) {
        keyChanges.minimaxKey = null;
        keyChanges.minimaxKeyLast4 = null;
      }

      const settings = { provider: data.provider, model: data.model, updatedBy: userId, ...keyChanges };
      await prisma.companyDocumentAiSettings.upsert({
        where: { companyId },
        update: settings,
        create: { companyId, ...settings },
      });

      logger.info('Configuración de lectura con IA actualizada', {
        data: {
          companyId,
          provider: data.provider,
          model: data.model,
          anthropicKeyChanged: 'anthropicKey' in keyChanges,
          minimaxKeyChanged: 'minimaxKey' in keyChanges,
        },
      });
      for (const path of PATHS) revalidatePath(path);
      return null;
    },
    'No se pudo guardar la configuración',
    () => logger.error('Error guardando la configuración de IA', { data: { companyId } })
  );
}

export async function testDocumentAiSettings(input: unknown): Promise<ActionResult<null>> {
  await checkPermission('company.general.users', 'update', { redirect: true });
  const companyId = (await getActiveCompanyId())!;

  return toActionResult(
    async () => {
      const data = parseInput(input);
      const label = DOCUMENT_AI_PROVIDER_LABELS[data.provider];
      const typed = data.provider === 'anthropic' ? data.anthropicKey : data.minimaxKey;
      let apiKey = typed ?? null;
      if (!apiKey) {
        const stored = await loadDocumentAiSettings(companyId);
        apiKey = (data.provider === 'anthropic' ? stored?.anthropicKey : stored?.minimaxKey) ?? null;
      }
      if (!apiKey) throw new UserFacingError(`Cargá la clave de ${label} para probarla`);

      const result = await testDocumentAiConnection({ provider: data.provider, model: data.model, apiKey });
      if (!result.ok) throw new UserFacingError(result.error);
      return null;
    },
    'No se pudo probar la conexión',
    () => logger.error('Error probando la conexión de IA', { data: { companyId } })
  );
}
