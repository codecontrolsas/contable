'use server';

import { hasActiveArcaCredential } from '@/shared/lib/arca/active-credential.server';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';

import { lookupPadronByCuit } from '../../../shared/padron/lookup.server';
import { buildPadronAddress } from '../../../shared/padron/padron-fill';

export interface LeadCuitLookupResult {
  found: boolean;
  data?: { name: string; address: string | null };
  errorMessage?: string;
}

/** ¿Se puede consultar el padrón desde el alta de leads? (permiso de crear leads y credencial ARCA activa) */
export async function canLookupLeadCuit(): Promise<boolean> {
  const result = await checkPermission('commercial.leads', 'create');
  if (!result.allowed) return false;
  const companyId = await getActiveCompanyId();
  if (!companyId) return false;
  return hasActiveArcaCredential(companyId);
}

/** Consulta el padrón de ARCA por CUIT para completar el alta de un lead. Nunca tira: devuelve errorMessage. */
export async function lookupLeadCuit(cuit: string): Promise<LeadCuitLookupResult> {
  const permission = await checkPermission('commercial.leads', 'create');
  if (!permission.allowed) {
    return { found: false, errorMessage: 'No tenés permiso para consultar el padrón de ARCA' };
  }

  const companyId = await getActiveCompanyId();
  if (!companyId) return { found: false, errorMessage: 'No hay una empresa activa' };

  const result = await lookupPadronByCuit(companyId, cuit);
  if (!result.found || !result.data) return { found: false, errorMessage: result.errorMessage };
  return {
    found: true,
    data: { name: result.data.legalName, address: buildPadronAddress(result.data) ?? null },
  };
}
