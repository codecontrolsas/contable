'use server';

import { dateKey, todayKey } from '@/shared/lib/followup';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { requireCompanyId, rethrowFollowupError } from '@/modules/commercial/features/followup/helpers.server';
import type { ClientSubscription } from './types';

/** Abonos de un cliente; `overdue` = venció y su renovación sigue abierta. */
export async function getClientSubscriptions(contractorId: string): Promise<ClientSubscription[]> {
  await checkPermission('commercial.subscriptions', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const rows = await prisma.crmSubscription.findMany({
      where: { companyId, contractorId },
      orderBy: { endDate: 'desc' },
      select: {
        id: true,
        name: true,
        amount: true,
        currency: true,
        startDate: true,
        endDate: true,
        status: true,
        notes: true,
        opportunities: {
          where: { stage: { notIn: ['WON', 'LOST'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true },
        },
      },
    });
    const today = todayKey();
    return rows.map((row) => {
      const endDate = dateKey(row.endDate);
      const openRenewalId = row.opportunities[0]?.id ?? null;
      return {
        id: row.id,
        name: row.name,
        amount: Number(row.amount),
        currency: row.currency,
        startDate: dateKey(row.startDate),
        endDate,
        status: row.status,
        notes: row.notes,
        openRenewalId,
        overdue: openRenewalId !== null && endDate < today,
      };
    });
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener los abonos', { contractorId });
  }
}
