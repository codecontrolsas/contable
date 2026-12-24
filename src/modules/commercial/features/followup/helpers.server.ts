import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { UserFacingError, toActionResult, type ActionResult } from '@/shared/utils/action-result';
import type { FollowupDb } from '@/modules/commercial/shared/followup/types';
import { assertOpportunityOwner } from '@/modules/commercial/shared/followup/opportunity-link.server';

/** Empresa activa o error de usuario. */
export async function requireCompanyId(): Promise<string> {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new UserFacingError('No hay empresa activa');
  return companyId;
}

/**
 * Verifica que el contacto, el presupuesto y la oportunidad referenciados sean de la empresa.
 * La oportunidad se valida contra el lead/cliente de `owner` (null, undefined o '' = sin oportunidad).
 */
export async function assertCompanyRefs(
  db: FollowupDb,
  companyId: string,
  refs: {
    contactId?: string;
    quoteId?: string;
    opportunityId?: string | null;
    owner?: { leadId?: string | null; contractorId?: string | null };
  }
): Promise<void> {
  if (refs.contactId) {
    const contact = await db.contact.findFirst({ where: { id: refs.contactId, companyId }, select: { id: true } });
    if (!contact) throw new UserFacingError('Contacto no encontrado');
  }
  if (refs.quoteId) {
    const quote = await db.quote.findFirst({ where: { id: refs.quoteId, companyId }, select: { id: true } });
    if (!quote) throw new UserFacingError('Presupuesto no encontrado');
  }
  if (refs.opportunityId) {
    await assertOpportunityOwner(db, { companyId, opportunityId: refs.opportunityId, ...refs.owner });
  }
}

/** Loguea y relanza: los UserFacingError conservan su mensaje, el resto se reemplaza por `fallback`. */
export function rethrowFollowupError(error: unknown, fallback: string, data: Record<string, unknown>): never {
  logger.error(fallback, { data: { error, ...data } });
  if (error instanceof UserFacingError) throw error;
  throw new Error(fallback);
}

/** Ejecuta una mutación y devuelve un ActionResult: el mensaje de los UserFacingError llega al usuario aun en producción. */
export function followupResult<T>(
  fn: () => Promise<T>,
  fallback: string,
  data: Record<string, unknown>
): Promise<ActionResult<T>> {
  return toActionResult(fn, fallback, (error) => logger.error(fallback, { data: { error, ...data } }));
}
