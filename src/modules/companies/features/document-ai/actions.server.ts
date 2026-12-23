'use server';

import { revalidatePath } from 'next/cache';

import { getActiveCompanyId } from '@/shared/lib/company';
import {
  CREDENTIAL_ENCRYPTION_MISSING,
  encryptCredential,
  isCredentialEncryptionReady,
} from '@/shared/lib/crypto/credentials.server';
import { getCurrentUserId } from '@/shared/lib/current-user';
import {
  loadDocumentAiSettings,
  loadDocumentAiSettingsWithMeta,
} from '@/shared/lib/document-ai/company-config.server';
import { testDocumentAiConnection } from '@/shared/lib/document-ai/connection.server';
import { DEFAULT_DOCUMENT_AI_MODEL, DOCUMENT_AI_PROVIDER_LABELS } from '@/shared/lib/document-ai/models';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { describeError } from '@/shared/utils/describe-error';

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

async function requireCompanyId(): Promise<string> {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');
  return companyId;
}

function parseInput(input: unknown): DocumentAiSettingsInput {
  const parsed = documentAiSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new UserFacingError(parsed.error.issues[0]?.message ?? 'Datos inválidos');
  }
  return parsed.data;
}

export async function getDocumentAiSettings(): Promise<DocumentAiSettingsView> {
  await checkPermission('company.general.users', 'view', { redirect: true });
  const companyId = await requireCompanyId();
  const encryptionReady = isCredentialEncryptionReady();
  // Sin la clave maestra no se descifra: lo explica el aviso de ARCA_ENCRYPTION_KEY, no "clave ilegible".
  const stored = await loadDocumentAiSettingsWithMeta(companyId, { decrypt: encryptionReady });

  return {
    provider: stored?.settings.provider ?? 'anthropic',
    model: stored?.settings.model ?? DEFAULT_DOCUMENT_AI_MODEL.anthropic,
    anthropicKeyLast4: stored?.keyLast4.anthropic ?? null,
    minimaxKeyLast4: stored?.keyLast4.minimax ?? null,
    anthropicKeyUnreadable: encryptionReady && Boolean(stored?.keyStored.anthropic) && !stored?.settings.keys.anthropic,
    minimaxKeyUnreadable: encryptionReady && Boolean(stored?.keyStored.minimax) && !stored?.settings.keys.minimax,
    encryptionReady,
  };
}

export async function saveDocumentAiSettings(input: unknown): Promise<ActionResult<null>> {
  await checkPermission('company.general.users', 'update', { redirect: true });
  const companyId = await requireCompanyId();
  const userId = await getCurrentUserId();

  return toActionResult(
    async () => {
      const data = parseInput(input);
      if (!isCredentialEncryptionReady()) throw new UserFacingError(CREDENTIAL_ENCRYPTION_MISSING);

      const stored = await loadDocumentAiSettings(companyId);
      const keepAnthropic = !data.clearAnthropicKey && Boolean(data.anthropicKey ?? stored?.keys.anthropic);
      const keepMinimax = !data.clearMinimaxKey && Boolean(data.minimaxKey ?? stored?.keys.minimax);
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
    (error) => logger.error('Error guardando la configuración de IA', { data: { companyId, error: describeError(error) } })
  );
}

export async function testDocumentAiSettings(input: unknown): Promise<ActionResult<null>> {
  await checkPermission('company.general.users', 'update', { redirect: true });
  const companyId = await requireCompanyId();

  return toActionResult(
    async () => {
      const data = parseInput(input);
      const label = DOCUMENT_AI_PROVIDER_LABELS[data.provider];
      const typed = data.provider === 'anthropic' ? data.anthropicKey : data.minimaxKey;
      let apiKey = typed ?? null;
      const cleared = data.provider === 'anthropic' ? data.clearAnthropicKey : data.clearMinimaxKey;
      // Si la clave se marcó para quitar y no se escribió otra, no se prueba la guardada.
      if (!apiKey && !cleared) {
        const stored = await loadDocumentAiSettings(companyId);
        apiKey = (data.provider === 'anthropic' ? stored?.keys.anthropic : stored?.keys.minimax) ?? null;
      }
      if (!apiKey) throw new UserFacingError(`Cargá la clave de ${label} para probarla`);

      const result = await testDocumentAiConnection({ provider: data.provider, model: data.model, apiKey });
      if (!result.ok) throw new UserFacingError(result.error);
      return null;
    },
    'No se pudo probar la conexión',
    (error) => logger.error('Error probando la conexión de IA', { data: { companyId, error: describeError(error) } })
  );
}
