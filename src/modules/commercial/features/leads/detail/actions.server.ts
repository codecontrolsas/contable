'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { dateKey, pickNextStep } from '@/shared/lib/followup';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';

/** Ficha de un lead: datos, contacto principal, presupuestos y próximo paso. */
export async function getLeadDetail(id: string) {
  await checkPermission('commercial.leads', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const lead = await prisma.lead.findFirst({
      where: { id, companyId, isActive: true },
      select: {
        id: true,
        name: true,
        taxId: true,
        email: true,
        phone: true,
        website: true,
        address: true,
        notes: true,
        status: true,
        discardReason: true,
        discardNote: true,
        discardedAt: true,
        convertedToClientId: true,
        contacts: {
          where: { isActive: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 1,
          select: { id: true, firstName: true, lastName: true, email: true, phone: true, position: true },
        },
        quotes: {
          orderBy: { issueDate: 'desc' },
          select: { id: true, number: true, issueDate: true, status: true, currency: true, total: true },
        },
        crmCommitments: {
          where: { status: 'PENDING', party: 'US' },
          select: { description: true, dueDate: true, party: true, status: true },
        },
      },
    });
    if (!lead) return null;

    const { contacts, quotes, crmCommitments, ...rest } = lead;
    const next = pickNextStep(crmCommitments);
    return {
      ...rest,
      contact: contacts[0] ?? null,
      nextStep: next ? { description: next.description, dueDate: dateKey(next.dueDate) } : null,
      quotes: quotes.map((q) => ({ ...q, total: Number(q.total) })),
    };
  } catch (error) {
    logger.error('Error getting lead detail', { data: { error, id } });
    throw new Error('Error al obtener el lead');
  }
}

export type LeadDetailData = NonNullable<Awaited<ReturnType<typeof getLeadDetail>>>;
export type LeadQuote = LeadDetailData['quotes'][number];
