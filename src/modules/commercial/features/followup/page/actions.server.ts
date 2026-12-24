'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';
import { getFollowupOverview, type FollowupOverview } from '@/shared/lib/followup/queries.server';
import { todayKey } from '@/shared/lib/followup';
import { ensureRenewalOpportunities } from '@/shared/lib/followup/renewals.server';
import { logger } from '@/shared/lib/logger';

const EMPTY: FollowupOverview = {
  overdue: [], today: [], upcoming: [], waitingOnThem: [], emailsToSend: [], emailsNoReply: [], leadsWithoutNextStep: [],
  stalledOpportunities: [], quotesNoReply: [], quotesExpiring: [], subscriptionsDue: [],
};

/** Datos de la pantalla Seguimiento: todo lo pendiente de la empresa activa. */
export async function getFollowupPageData(): Promise<FollowupOverview> {
  await checkPermission('commercial.followup', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) return EMPTY;
  try {
    await ensureRenewalOpportunities(companyId);
    const overview = await getFollowupOverview(companyId, todayKey());
    // Las secciones de oportunidades y presupuestos exigen su propio permiso de lectura (sin redirigir)
    const [opportunities, quotes, subscriptions] = await Promise.all([
      checkPermission('commercial.opportunities', 'view'),
      checkPermission('commercial.quotes', 'view'),
      checkPermission('commercial.subscriptions', 'view'),
    ]);
    return {
      ...overview,
      stalledOpportunities: opportunities.allowed ? overview.stalledOpportunities : [],
      quotesNoReply: quotes.allowed ? overview.quotesNoReply : [],
      quotesExpiring: quotes.allowed ? overview.quotesExpiring : [],
      subscriptionsDue: subscriptions.allowed ? overview.subscriptionsDue : [],
    };
  } catch (error) {
    logger.error('Error al obtener el seguimiento', { data: { error } });
    throw new Error('Error al obtener el seguimiento');
  }
}
