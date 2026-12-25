'use server';

import { LeadStatus } from '@/generated/prisma/enums';
import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { buildFiltersWhere, buildDateRangeFiltersWhere } from '@/shared/components/common/DataTable/helpers';
import { getCurrentUserId } from '@/shared/lib/current-user';
import { leadStatusLabels } from '@/shared/utils/mappers';
import { dateFromKey, dateKey, todayKey } from '@/shared/lib/followup';
import { autoStartSequence, stopSequenceRuns } from '@/shared/lib/followup/sequences.server';
import { buildFollowupFilterWhere } from './followup-filter';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { transferLeadFollowupToClient } from '@/modules/commercial/shared/followup/transfer.server';
import { revalidatePath } from 'next/cache';
import { UserFacingError } from '@/shared/utils/action-result';
import { websiteForSave } from '@/modules/commercial/shared/website-field';
import { applyEntityContactChanges, linkContactToOwner } from '@/modules/commercial/shared/followup/contact-link.server';

interface GetLeadsParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: LeadStatus;
  filters?: Record<string, string[]>;
}

/**
 * Obtiene la lista de leads con paginación
 */
export async function getLeads(params: GetLeadsParams = {}) {
  await checkPermission('commercial.leads', 'view', { redirect: true });
  const { page = 1, pageSize = 10, search, status, filters = {} } = params;
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const filtersWhere = buildFiltersWhere(filters, { status: 'status' }, { exclude: ['name', 'email', 'phone', 'createdAt', 'nextStep'] });

    // Filtros de texto
    const textFields = ['name', 'email', 'phone'] as const;
    const textWhere = textFields.reduce<Record<string, unknown>>((acc, field) => {
      const val = filters[field]?.[0];
      if (val) acc[field] = { contains: val, mode: 'insensitive' as const };
      return acc;
    }, {});

    // Filtro de rango de fecha
    const dateFiltersWhere = buildDateRangeFiltersWhere(filters, ['createdAt']);

    // El facet "Seguimiento" vive en la columna 'nextStep' de la tabla
    const followupValues = filters.nextStep ?? [];
    const today = dateFromKey(todayKey());

    const where = {
      companyId,
      isActive: true,
      ...(followupValues.length > 0 && { AND: [buildFollowupFilterWhere(followupValues, today)] }),
      ...(status && { status }),
      ...filtersWhere,
      ...textWhere,
      ...dateFiltersWhere,
    };

    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        select: {
          id: true,
          name: true,
          taxId: true,
          email: true,
          phone: true,
          website: true,
          address: true,
          status: true,
          notes: true,
          discardReason: true,
          discardNote: true,
          convertedAt: true,
          createdAt: true,
          contacts: {
            where: { isActive: true },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            take: 1,
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              position: true,
            },
          },
          convertedToClient: {
            select: {
              id: true,
              name: true,
            },
          },
          crmCommitments: {
            where: { status: 'PENDING', party: 'US' },
            orderBy: { dueDate: 'asc' },
            take: 1,
            select: { description: true, dueDate: true },
          },
          crmActivities: {
            where: { type: { not: 'SYSTEM' } },
            orderBy: { occurredAt: 'desc' },
            take: 1,
            select: { occurredAt: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.lead.count({ where }),
    ]);

    return {
      data: leads.map(({ contacts, crmCommitments, crmActivities, ...lead }) => ({
        ...lead,
        contact: contacts[0] ?? null,
        nextStep: crmCommitments[0]
          ? { description: crmCommitments[0].description, dueDate: dateKey(crmCommitments[0].dueDate) }
          : null,
        lastContactAt: crmActivities[0]?.occurredAt ?? null,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  } catch (error) {
    logger.error('Error getting leads', { data: { error, params } });
    throw new Error('Error al obtener leads');
  }
}

/**
 * Obtiene un lead por ID
 */
export async function getLeadById(id: string) {
  await checkPermission('commercial.leads', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const lead = await prisma.lead.findFirst({
      where: { id, companyId },
      include: {
        contacts: {
          where: { isActive: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 1,
        },
        convertedToClient: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!lead) throw new Error('Lead no encontrado');
    const { contacts, ...rest } = lead;
    return { ...rest, contact: contacts[0] ?? null };
  } catch (error) {
    logger.error('Error getting lead by id', { data: { error, id } });
    throw error instanceof Error ? error : new Error('Error al obtener el lead');
  }
}

/**
 * Obtiene contactos disponibles (sin asignar a cliente ni lead)
 * @param currentContactId - ID del contacto actual para incluirlo en la lista al editar
 */
export async function getAvailableContactsForLead(currentContactId?: string) {
  await checkPermission('commercial.leads', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) return [];

  try {
    return await prisma.contact.findMany({
      where: {
        companyId,
        isActive: true,
        OR: [
          // Contactos sin asignar
          { contractorId: null, leadId: null },
          // O el contacto actual (para que aparezca en el select al editar)
          ...(currentContactId ? [{ id: currentContactId }] : []),
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        position: true,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  } catch (error) {
    logger.error('Error getting available contacts for lead', { data: { error } });
    return [];
  }
}

export interface CreateLeadInput {
  name: string;
  taxId?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  notes?: string;
  contactId?: string; // Para vincular un contacto existente
  contact?: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    position?: string;
  };
}

/**
 * Crea un nuevo lead
 */
export async function createLead(input: CreateLeadInput) {
  await checkPermission('commercial.leads', 'create', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Contacto nuevo: se crea como principal. Contacto existente: se vincula (de esta empresa) en la misma transacción.
    const contactData = input.contactId
      ? undefined
      : input.contact
        ? {
            create: {
              companyId,
              firstName: input.contact.firstName,
              lastName: input.contact.lastName,
              email: input.contact.email || null,
              phone: input.contact.phone || null,
              position: input.contact.position || null,
              isPrimary: true,
            },
          }
        : undefined;

    const createdBy = (await getCurrentUserId()) ?? '';
    const lead = await prisma.$transaction(async (tx) => {
      const created = await tx.lead.create({
        data: {
          companyId,
          name: input.name,
          taxId: input.taxId || null,
          email: input.email || null,
          phone: input.phone || null,
          website: websiteForSave(input.website),
          address: input.address || null,
          notes: input.notes || null,
          contacts: contactData,
        },
        select: { id: true },
      });
      if (input.contactId) {
        await linkContactToOwner(tx, { companyId, contactId: input.contactId, owner: { leadId: created.id }, primary: 'ifNone' });
      }
      await autoStartSequence(tx, {
        companyId,
        trigger: 'LEAD_CREATED',
        target: { leadId: created.id },
        createdBy,
        today: todayKey(),
      });
      return created;
    });

    revalidatePath('/dashboard/company/commercial/leads');
    revalidatePath('/dashboard/company/commercial/contacts');
    return lead;
  } catch (error) {
    logger.error('Error creating lead', { data: { error, input } });
    throw error instanceof UserFacingError ? error : new Error('Error al crear el lead');
  }
}

/** Descartar exige motivo y recuperar lo limpia: van por discardLead / recoverLead, no por un cambio de estado. */
function assertNotDiscardChange(from: LeadStatus, to: LeadStatus) {
  if (from !== to && (from === 'REJECTED' || to === 'REJECTED')) {
    throw new UserFacingError('Usá Descartar o Recuperar para cambiar este estado');
  }
}

export interface UpdateLeadInput extends Partial<CreateLeadInput> {
  status?: LeadStatus;
  unlinkContact?: boolean; // Para desvincular el contacto actual
}

/**
 * Actualiza un lead existente
 */
export async function updateLead(id: string, input: UpdateLeadInput) {
  await checkPermission('commercial.leads', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const existing = await prisma.lead.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        status: true,
        contacts: {
          where: { isActive: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!existing) throw new Error('Lead no encontrado');
    if (input.status) assertNotDiscardChange(existing.status, input.status);
    const createdBy = (await getCurrentUserId()) ?? '';

    const primaryContact = existing.contacts[0] ?? null;

    // El contacto principal es el que ven las pantallas; los demás quedan intactos
    const lead = await prisma.$transaction(async (tx) => {
      await applyEntityContactChanges(tx, {
        companyId,
        owner: { leadId: id },
        currentPrimaryId: primaryContact?.id ?? null,
        unlinkContact: input.unlinkContact,
        contactId: input.contactId,
        contact: input.contact,
      });
      const updated = await tx.lead.update({
        where: { id },
        data: {
          name: input.name,
          taxId: input.taxId || null,
          email: input.email || null,
          phone: input.phone || null,
          website: websiteForSave(input.website),
          address: input.address || null,
          notes: input.notes || null,
          status: input.status,
        },
        select: { id: true },
      });

      if (input.status && input.status !== existing.status) {
        await recordCrmEvent(tx, {
          companyId,
          leadId: id,
          event: 'LEAD_STATUS_CHANGED',
          summary: `Estado: ${leadStatusLabels[existing.status]} → ${leadStatusLabels[input.status]}`,
          createdBy,
        });
      }
      return updated;
    });

    revalidatePath('/dashboard/company/commercial/leads');
    revalidatePath(`/dashboard/company/commercial/leads/${id}`);
    revalidatePath('/dashboard/company/commercial/contacts');
    revalidatePath('/dashboard/company/commercial/followup');
    return lead;
  } catch (error) {
    logger.error('Error updating lead', { data: { error, id, input } });
    throw error instanceof Error ? error : new Error('Error al actualizar el lead');
  }
}

/**
 * Actualiza el estado de un lead
 */
export async function updateLeadStatus(id: string, status: LeadStatus) {
  await checkPermission('commercial.leads', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const existing = await prisma.lead.findFirst({
      where: { id, companyId },
      select: { id: true, status: true },
    });

    if (!existing) throw new Error('Lead no encontrado');

    assertNotDiscardChange(existing.status, status);

    if (existing.status !== status) {
      const createdBy = (await getCurrentUserId()) ?? '';
      await prisma.$transaction(async (tx) => {
        await tx.lead.update({ where: { id }, data: { status } });
        await recordCrmEvent(tx, {
          companyId,
          leadId: id,
          event: 'LEAD_STATUS_CHANGED',
          summary: `Estado: ${leadStatusLabels[existing.status]} → ${leadStatusLabels[status]}`,
          createdBy,
        });
      });
    }

    revalidatePath('/dashboard/company/commercial/leads');
    revalidatePath(`/dashboard/company/commercial/leads/${id}`);
    revalidatePath('/dashboard/company/commercial/followup');
    return { success: true };
  } catch (error) {
    logger.error('Error updating lead status', { data: { error, id, status } });
    throw error instanceof Error ? error : new Error('Error al actualizar el estado');
  }
}

export interface ConvertLeadInput {
  address?: string;
  phone?: string;
  email?: string;
}

/**
 * Convierte un lead a cliente
 */
export async function convertLeadToClient(id: string, additionalData?: ConvertLeadInput) {
  await checkPermission('commercial.leads', 'approve', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const lead = await prisma.lead.findFirst({
      where: { id, companyId },
    });

    if (!lead) throw new Error('Lead no encontrado');
    if (lead.status === 'CONVERTED') throw new Error('Este lead ya fue convertido');

    const createdBy = (await getCurrentUserId()) ?? '';

    // Crear el cliente en una transacción
    const result = await prisma.$transaction(async (tx) => {
      // 1. Crear el cliente
      const client = await tx.contractor.create({
        data: {
          companyId,
          name: lead.name,
          taxId: lead.taxId,
          email: additionalData?.email || lead.email,
          phone: additionalData?.phone || lead.phone,
          website: lead.website,
          address: additionalData?.address || lead.address,
        },
        select: { id: true },
      });

      // 2. Pasar al cliente el seguimiento, los presupuestos y los contactos del lead
      await transferLeadFollowupToClient(tx, {
        companyId,
        leadId: lead.id,
        contractorId: client.id,
        createdBy,
      });

      // 3. Actualizar el lead como convertido
      await tx.lead.update({
        where: { id },
        data: {
          status: 'CONVERTED',
          convertedAt: new Date(),
          convertedToClientId: client.id,
        },
      });

      return client;
    });

    revalidatePath('/dashboard/company/commercial/leads');
    revalidatePath('/dashboard/company/commercial/clients');
    revalidatePath(`/dashboard/company/commercial/leads/${id}`);
    revalidatePath('/dashboard/company/commercial/followup');

    return result;
  } catch (error) {
    logger.error('Error converting lead to client', { data: { error, id } });
    throw error instanceof Error ? error : new Error('Error al convertir el lead');
  }
}

/**
 * Elimina un lead (soft delete)
 */
export async function deleteLead(id: string) {
  await checkPermission('commercial.leads', 'delete', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const existing = await prisma.lead.findFirst({
      where: { id, companyId },
      select: { id: true },
    });

    if (!existing) throw new Error('Lead no encontrado');

    const createdBy = (await getCurrentUserId()) ?? '';
    await prisma.$transaction(async (tx) => {
      await tx.lead.update({ where: { id }, data: { isActive: false } });
      await stopSequenceRuns(tx, { companyId, where: { leadId: id }, reason: 'LEAD_REJECTED', createdBy });
    });

    revalidatePath('/dashboard/company/commercial/leads');
    return { success: true };
  } catch (error) {
    logger.error('Error deleting lead', { data: { error, id } });
    throw error instanceof Error ? error : new Error('Error al eliminar el lead');
  }
}

// ============================================
// Facet Counts
// ============================================

export async function getLeadFacetCounts() {
  await checkPermission('commercial.leads', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const today = dateFromKey(todayKey());
  const base = { companyId, isActive: true };
  const [statusCounts, overdue, none] = await Promise.all([
    prisma.lead.groupBy({
      by: ['status'],
      where: base,
      _count: { status: true },
    }),
    prisma.lead.count({ where: { ...base, ...buildFollowupFilterWhere(['overdue'], today) } }),
    prisma.lead.count({ where: { ...base, ...buildFollowupFilterWhere(['none'], today) } }),
  ]);

  return {
    status: Object.fromEntries(statusCounts.map((s) => [s.status, s._count.status])),
    followup: { overdue, none },
  };
}

// Tipos inferidos
export type LeadListItem = Awaited<ReturnType<typeof getLeads>>['data'][number];
export type LeadDetail = Awaited<ReturnType<typeof getLeadById>>;
export type AvailableContactForLead = Awaited<ReturnType<typeof getAvailableContactsForLead>>[number];
