'use server';

import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';
import { encryptCredential } from '@/shared/lib/crypto/credentials.server';
import { revalidatePath } from 'next/cache';

// ============================================
// CRUD DE CREDENCIALES
// ============================================

export async function getArcaCredentials() {
  await checkPermission('company.general', 'view', { redirect: true });

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const credentials = await prisma.arcaCredential.findMany({
      where: { companyId },
      select: {
        id: true,
        cuit: true,
        environment: true,
        tokenExpiry: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { environment: 'asc' },
    });

    return credentials.map((c) => ({
      id: c.id,
      cuit: c.cuit,
      environment: c.environment,
      hasValidToken: c.tokenExpiry ? c.tokenExpiry > new Date() : false,
      tokenExpiry: c.tokenExpiry,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
  } catch (error) {
    logger.error('Error al obtener credenciales ARCA', { data: { error, companyId } });
    throw error;
  }
}

interface SaveCredentialInput {
  cuit: string;
  environment: string;
  certificate: ArrayBuffer;
  privateKey: ArrayBuffer;
}

export async function saveArcaCredential(input: SaveCredentialInput) {
  await checkPermission('company.general', 'update', { redirect: true });

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const certBuffer = Buffer.from(input.certificate);
    const keyBuffer = Buffer.from(input.privateKey);

    // Cifrar certificado y clave privada — convertir a Uint8Array para Prisma 7
    const encryptedCert = new Uint8Array(encryptCredential(certBuffer));
    const encryptedKey = new Uint8Array(encryptCredential(keyBuffer));

    const result = await prisma.arcaCredential.upsert({
      where: {
        companyId_environment: {
          companyId,
          environment: input.environment,
        },
      },
      update: {
        cuit: input.cuit,
        certificate: encryptedCert,
        privateKey: encryptedKey,
        token: null,
        sign: null,
        tokenExpiry: null,
      },
      create: {
        companyId,
        cuit: input.cuit,
        environment: input.environment,
        certificate: encryptedCert,
        privateKey: encryptedKey,
      },
      select: { id: true },
    });

    logger.info('Credencial ARCA guardada', {
      data: { companyId, environment: input.environment, cuit: input.cuit },
    });

    revalidatePath('/dashboard/company/settings/arca');

    return result;
  } catch (error) {
    logger.error('Error al guardar credencial ARCA', { data: { error, companyId } });
    throw error;
  }
}

export async function deleteArcaCredential(id: string) {
  await checkPermission('company.general', 'delete', { redirect: true });

  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    await prisma.arcaCredential.delete({ where: { id } });

    logger.info('Credencial ARCA eliminada', { data: { companyId, id } });
    revalidatePath('/dashboard/company/settings/arca');
  } catch (error) {
    logger.error('Error al eliminar credencial ARCA', { data: { error, companyId, id } });
    throw error;
  }
}
