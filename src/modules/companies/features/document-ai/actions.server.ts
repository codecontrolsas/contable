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
  DOCUMENT_AI_KEY_COLUMNS,
  loadDocumentAiSettings,
  loadDocumentAiSettingsWithMeta,
} from '@/shared/lib/document-ai/company-config.server';
import { testDocumentAiConnection } from '@/shared/lib/document-ai/connection.server';
import {
  DEFAULT_DOCUMENT_AI_MODEL,
  DOCUMENT_AI_PROVIDER_LABELS,
  DOCUMENT_AI_PROVIDERS,
} from '@/shared/lib/document-ai/models';
import type { DocumentAiProviderName } from '@/shared/lib/document-ai/types';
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

  const keys = Object.fromEntries(
    DOCUMENT_AI_PROVIDERS.map((name) => [
      name,
      {
        last4: stored?.keyLast4[name] ?? null,
        unreadable: encryptionReady && Boolean(stored?.keyStored[name]) && !stored?.settings.keys[name],
      },
    ])
  ) as DocumentAiSettingsView['keys'];

  return {
    provider: stored?.settings.provider ?? 'anthropic',
    model: stored?.settings.model ?? DEFAULT_DOCUMENT_AI_MODEL.anthropic,
    keys,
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
      const keepsKey = (name: DocumentAiProviderName) =>
        Boolean(data.keys[name]) || (!data.clearKeys[name] && Boolean(stored?.keys[name]));
      if (!keepsKey(data.provider)) {
        throw new UserFacingError(`Para usar ${DOCUMENT_AI_PROVIDER_LABELS[data.provider]} cargá su clave`);
      }

      const keyChanges: Record<string, Uint8Array<ArrayBuffer> | string | null> = {};
      const keysChanged: DocumentAiProviderName[] = [];
      for (const name of DOCUMENT_AI_PROVIDERS) {
        const columns = DOCUMENT_AI_KEY_COLUMNS[name];
        const typed = data.keys[name];
        if (typed) {
          keyChanges[columns.key] = new Uint8Array(encryptCredential(Buffer.from(typed, 'utf8')));
          keyChanges[columns.last4] = typed.slice(-4);
          keysChanged.push(name);
        } else if (data.clearKeys[name]) {
          keyChanges[columns.key] = null;
          keyChanges[columns.last4] = null;
          keysChanged.push(name);
        }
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
          keysChanged,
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
      let apiKey = data.keys[data.provider] ?? null;
      // Si la clave se marcó para quitar y no se escribió otra, no se prueba la guardada.
      if (!apiKey && !data.clearKeys[data.provider]) {
        const stored = await loadDocumentAiSettings(companyId);
        apiKey = stored?.keys[data.provider] ?? null;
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
