'use server';

import { z } from 'zod';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { ACTIVE_LEAD_STATUSES, todayKey } from '@/shared/lib/followup';
import { ensureRenewalOpportunities } from '@/shared/lib/followup/renewals.server';
import {
  getOpportunityBoard,
  opportunityCardSelect,
  toOpportunityCard,
} from '@/shared/lib/followup/opportunities.server';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { targetWhere } from '@/modules/commercial/shared/followup/target.server';
import { getEntityFollowup, getFollowupQuoteOptions } from '@/modules/commercial/features/followup/queries.server';
import { requireCompanyId, rethrowFollowupError } from '@/modules/commercial/features/followup/helpers.server';
import type { QuoteOption } from '@/modules/commercial/features/followup/types';
import type {
  EntityOpportunities,
  OpportunityBoard,
  OpportunityDetail,
  OpportunityQuote,
  OwnerOption,
} from './types';

const LINKABLE_QUOTES_LIMIT = 20;
const OWNER_OPTIONS_LIMIT = 20;

const quoteSelect = { id: true, number: true, status: true, total: true, currency: true, issueDate: true } as const;

const toQuote = (q: {
  id: string; number: string; status: OpportunityQuote['status']; total: { toString(): string };
  currency: OpportunityQuote['currency']; issueDate: Date;
}): OpportunityQuote => ({ ...q, total: Number(q.total), issueDate: todayKey(q.issueDate) });

/** Tablero de oportunidades de la empresa activa. */
export async function getBoard(): Promise<OpportunityBoard> {
  await checkPermission('commercial.opportunities', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    await ensureRenewalOpportunities(companyId);
    return await getOpportunityBoard(companyId);
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener el tablero de oportunidades', {});
  }
}

/** Ficha de una oportunidad para el panel lateral. */
export async function getOpportunityDetail(id: string): Promise<OpportunityDetail | null> {
  await checkPermission('commercial.opportunities', 'view', { redirect: true });
  try {
    if (!z.guid().safeParse(id).success) return null;
    const companyId = await requireCompanyId();
    const row = await prisma.crmOpportunity.findFirst({
      where: { id, companyId },
      select: { ...opportunityCardSelect, leadId: true, contractorId: true, lossReason: true, lossNote: true },
    });
    if (!row) return null;

    const target: FollowupTarget = row.contractorId
      ? { kind: 'client', id: row.contractorId }
      : { kind: 'lead', id: row.leadId ?? '' };
    const owners = [
      ...(row.leadId ? [{ leadId: row.leadId }] : []),
      ...(row.contractorId ? [{ contractorId: row.contractorId }] : []),
    ];

    const [canSeeQuotes, canSeeFollowup] = await Promise.all([
      checkPermission('commercial.quotes', 'view'),
      checkPermission('commercial.followup', 'view'),
    ]);
    const [linked, linkable] = canSeeQuotes.allowed
      ? await Promise.all([
          prisma.quote.findMany({
            where: { companyId, opportunityId: id },
            select: quoteSelect,
            orderBy: { issueDate: 'desc' },
          }),
          prisma.quote.findMany({
            where: { companyId, opportunityId: null, OR: owners },
            select: quoteSelect,
            orderBy: { createdAt: 'desc' },
            take: LINKABLE_QUOTES_LIMIT,
          }),
        ])
      : [null, null];
    // Sin lead ni cliente (ambos eliminados) no hay a quién pedirle el seguimiento
    const followup =
      canSeeFollowup.allowed && owners.length > 0 ? await getEntityFollowup(target, { opportunityId: id }) : null;

    return {
      ...toOpportunityCard(row, todayKey()),
      lossReason: row.lossReason,
      lossNote: row.lossNote,
      amountManual: row.amount === null ? null : Number(row.amount),
      currency: row.currency,
      quotes: linked ? linked.map(toQuote) : null,
      linkableQuotes: linkable ? linkable.map(toQuote) : null,
      followup,
    };
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener la oportunidad', { id });
  }
}

/** Presupuestos de la empresa para el diálogo de correo del panel (el módulo de seguimiento es solo de servidor). */
export async function getOpportunityQuoteOptions(target: FollowupTarget): Promise<QuoteOption[]> {
  await checkPermission('commercial.followup', 'view', { redirect: true });
  return getFollowupQuoteOptions(target);
}

/** Oportunidades de un lead o cliente: abiertas y cerradas. */
export async function getEntityOpportunities(target: FollowupTarget): Promise<EntityOpportunities> {
  await checkPermission('commercial.opportunities', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const rows = await prisma.crmOpportunity.findMany({
      where: { companyId, ...targetWhere(target) },
      select: opportunityCardSelect,
      orderBy: { createdAt: 'desc' },
    });
    const today = todayKey();
    const cards = rows.map((row) => toOpportunityCard(row, today));
    return {
      open: cards.filter((c) => c.stage !== 'WON' && c.stage !== 'LOST'),
      closed: cards.filter((c) => c.stage === 'WON' || c.stage === 'LOST'),
    };
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener las oportunidades', { target });
  }
}

/** Leads activos (no convertidos) y clientes activos que coinciden con la búsqueda, para "Nueva oportunidad". */
export async function getOpportunityOwnerOptions(query: string): Promise<OwnerOption[]> {
  await checkPermission('commercial.opportunities', 'create', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const name = { contains: query.trim(), mode: 'insensitive' as const };
    const [leads, clients] = await Promise.all([
      prisma.lead.findMany({
        where: { companyId, isActive: true, status: { in: ACTIVE_LEAD_STATUSES }, convertedToClientId: null, name },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: OWNER_OPTIONS_LIMIT,
      }),
      prisma.contractor.findMany({
        where: { companyId, isActive: true, name },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: OWNER_OPTIONS_LIMIT,
      }),
    ]);
    return [
      ...leads.map((l) => ({ kind: 'lead' as const, ...l })),
      ...clients.map((c) => ({ kind: 'client' as const, ...c })),
    ]
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .slice(0, OWNER_OPTIONS_LIMIT);
  } catch (error) {
    rethrowFollowupError(error, 'Error al buscar leads y clientes', { query });
  }
}
