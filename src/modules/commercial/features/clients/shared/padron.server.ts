'use server';

import type { CustomerTaxCondition } from '@/generated/prisma/enums';
import { hasActiveArcaCredential } from '@/shared/lib/arca/active-credential.server';
import { lookupTaxpayer } from '@/shared/lib/arca/service.server';
import { getActiveCompanyId } from '@/shared/lib/company';
import { normalizeCuit } from '@/shared/lib/document-ai/normalize';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';

export interface ClientCuitLookupResult {
  found: boolean;
  data?: {
    legalName: string;
    taxCondition: CustomerTaxCondition;
    address?: string;
    city?: string;
    province?: string;
    zipCode?: string;
  };
  errorMessage?: string;
}

/** ¿La empresa activa puede consultar el padrón de ARCA? (credencial activa y con certificado) */
export async function canLookupClientCuit(): Promise<boolean> {
  // El botón lo usa lookupClientCuit, que exige 'create': se oculta a quien no pueda usarlo
  const result = await checkPermission('commercial.clients', 'create');
  if (!result.allowed) return false;
  const companyId = await getActiveCompanyId();
  if (!companyId) return false;
  return hasActiveArcaCredential(companyId);
}

/** Consulta el padrón de ARCA por CUIT para completar el alta de un cliente. Nunca tira: devuelve errorMessage. */
export async function lookupClientCuit(cuit: string): Promise<ClientCuitLookupResult> {
  const permission = await checkPermission('commercial.clients', 'create');
  if (!permission.allowed) {
    return { found: false, errorMessage: 'No tenés permiso para consultar el padrón de ARCA' };
  }

  const companyId = await getActiveCompanyId();
  if (!companyId) return { found: false, errorMessage: 'No hay una empresa activa' };

  const digits = normalizeCuit(cuit ?? '');
  if (!digits) {
    return { found: false, errorMessage: 'El CUIT no es válido: revisá los 11 dígitos y el dígito verificador' };
  }

  try {
    if (!(await hasActiveArcaCredential(companyId))) {
      return {
        found: false,
        errorMessage: 'Configurá una credencial de ARCA activa para consultar el padrón',
      };
    }

    const result = await lookupTaxpayer(companyId, digits);
    if (!result.found || !result.data) {
      return {
        found: false,
        errorMessage: result.errorMessage ?? 'No se encontró información para ese CUIT',
      };
    }

    const { legalName, taxCondition, address, city, province, zipCode } = result.data;
    return { found: true, data: { legalName, taxCondition, address, city, province, zipCode } };
  } catch (error) {
    logger.error('Error al consultar el CUIT de un cliente en el padrón', {
      data: { companyId, error: error instanceof Error ? error.message : 'Error desconocido' },
    });
    return { found: false, errorMessage: 'No se pudo consultar el padrón de ARCA. Intentá de nuevo.' };
  }
}
