'use server';

import { hasActiveArcaCredential } from '@/shared/lib/arca/active-credential.server';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';

import { lookupPadronByCuit } from '../../../shared/padron/lookup.server';
import type { PadronLookupResult } from '../../../shared/padron/padron-fill';

export type ClientCuitLookupResult = PadronLookupResult;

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

  return lookupPadronByCuit(companyId, cuit);
}
