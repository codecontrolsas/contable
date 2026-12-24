'use server';

import { prisma } from '@/shared/lib/prisma';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkPermission } from '@/shared/lib/permissions';
import { OPEN_OPPORTUNITY_STAGES } from '@/shared/lib/followup/constants';

export async function getActiveCustomersForQuote() {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  return prisma.contractor.findMany({
    where: { companyId, isActive: true },
    select: { id: true, name: true, taxId: true, email: true },
    orderBy: { name: 'asc' },
  });
}

export async function getActiveLeadsForQuote() {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  return prisma.lead.findMany({
    where: { companyId, isActive: true, convertedAt: null },
    select: { id: true, name: true, email: true, phone: true },
    orderBy: { name: 'asc' },
  });
}

export async function getActiveProductsForQuote() {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const products = await prisma.product.findMany({
    where: { companyId, status: 'ACTIVE', usage: { in: ['SALE', 'PURCHASE_SALE'] } },
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      unitOfMeasure: true,
      salePrice: true,
      vatRate: true,
    },
    orderBy: { name: 'asc' },
  });

  return products.map((p) => ({
    ...p,
    salePrice: Number(p.salePrice),
    vatRate: Number(p.vatRate),
  }));
}

/**
 * Oportunidades abiertas de un lead o cliente para el campo "Oportunidad" del presupuesto
 * (más la que el presupuesto ya tiene, aunque esté cerrada). Devuelve null si el usuario
 * no puede ver oportunidades: el campo se oculta.
 */
export async function getOpportunitiesForQuote(
  target: { kind: 'lead' | 'client'; id: string },
  currentOpportunityId?: string
): Promise<{ id: string; name: string }[] | null> {
  await checkPermission('commercial.quotes', 'view', { redirect: true });
  const { allowed } = await checkPermission('commercial.opportunities', 'view');
  if (!allowed) return null;
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const owner = target.kind === 'lead' ? { leadId: target.id } : { contractorId: target.id };
  return prisma.crmOpportunity.findMany({
    where: {
      companyId,
      ...owner,
      OR: [
        { stage: { in: OPEN_OPPORTUNITY_STAGES } },
        ...(currentOpportunityId ? [{ id: currentOpportunityId }] : []),
      ],
    },
    select: { id: true, name: true },
    orderBy: { createdAt: 'desc' },
  });
}
