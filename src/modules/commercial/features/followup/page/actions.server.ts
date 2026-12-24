'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';
import { getFollowupOverview, type FollowupOverview } from '@/shared/lib/followup/queries.server';
import { todayKey } from '@/shared/lib/followup';
import { logger } from '@/shared/lib/logger';

const EMPTY: FollowupOverview = {
  overdue: [], today: [], upcoming: [], waitingOnThem: [], emailsToSend: [], emailsNoReply: [], leadsWithoutNextStep: [],
};

/** Datos de la pantalla Seguimiento: todo lo pendiente de la empresa activa. */
export async function getFollowupPageData(): Promise<FollowupOverview> {
  await checkPermission('commercial.followup', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) return EMPTY;
  try {
    return await getFollowupOverview(companyId, todayKey());
  } catch (error) {
    logger.error('Error al obtener el seguimiento', { data: { error } });
    throw new Error('Error al obtener el seguimiento');
  }
}
