'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { buildFiltersWhere } from '@/shared/components/common/DataTable/helpers';
import { describeError } from '@/shared/utils/describe-error';
import { revalidatePath } from 'next/cache';

interface GetClientsParams {
  page?: number;
  pageSize?: number;
  isActive?: boolean;
  filters?: Record<string, string[]>;
}

/**
 * Obtiene la lista de clientes (contratistas) con paginación
 */
export async function getClients(params: GetClientsParams = {}) {
  await checkPermission('commercial.clients', 'view', { redirect: true });
  const { page = 1, pageSize = 10, isActive, filters = {} } = params;
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Filtros faceted (solo isActive necesita conversión especial)
    const facetedWhere = buildFiltersWhere(filters, {}, { exclude: ['isActive', 'name', 'taxId', 'email', 'phone'] });

    // Filtros de texto
    const textFields = ['name', 'taxId', 'email', 'phone'] as const;
    const textWhere = textFields.reduce<Record<string, unknown>>((acc, field) => {
      const val = filters[field]?.[0];
      if (val) acc[field] = { contains: val, mode: 'insensitive' as const };
      return acc;
    }, {});

    // isActive: boolean desde faceted filter (valores son strings 'true'/'false')
    let isActiveFilter: boolean | undefined = isActive;
    if (filters.isActive && filters.isActive.length > 0) {
      const val = filters.isActive[0];
      if (val === 'true') isActiveFilter = true;
      else if (val === 'false') isActiveFilter = false;
    }

    const where = {
      companyId,
      ...facetedWhere,
      ...textWhere,
      ...(isActiveFilter !== undefined && { isActive: isActiveFilter }),
    };

    const [clients, total] = await Promise.all([
      prisma.contractor.findMany({
        where,
        select: {
          id: true,
          name: true,
          taxId: true,
          email: true,
          phone: true,
          address: true,
          isActive: true,
          terminationDate: true,
          createdAt: true,
          // Campos comerciales
          taxCondition: true,
          paymentTermDays: true,
          creditLimit: true,
          priceListId: true,
          defaultAccountId: true,
          _count: {
            select: {
              vehicleAllocations: true,
              employeeAllocations: true,
            },
          },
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
          priceList: {
            select: {
              id: true,
              name: true,
            },
          },
          defaultAccount: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
        orderBy: { name: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.contractor.count({ where }),
    ]);

    return {
      data: clients.map(({ contacts, ...client }) => ({
        ...client,
        contact: contacts[0] ?? null,
        creditLimit: client.creditLimit != null ? Number(client.creditLimit) : null,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  } catch (error) {
    logger.error('Error getting clients', { data: { error, params } });
    throw new Error('Error al obtener clientes');
  }
}

/**
 * Obtiene un cliente por ID
 */
export async function getClientById(id: string) {
  await checkPermission('commercial.clients', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const client = await prisma.contractor.findFirst({
      where: { id, companyId },
      include: {
        contacts: {
          where: { isActive: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 1,
        },
        vehicleAllocations: {
          include: {
            vehicle: {
              select: {
                id: true,
                internNumber: true,
                domain: true,
              },
            },
          },
        },
        employeeAllocations: {
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeNumber: true,
              },
            },
          },
        },
      },
    });

    if (!client) throw new Error('Cliente no encontrado');
    const { contacts, ...rest } = client;
    return { ...rest, contact: contacts[0] ?? null };
  } catch (error) {
    logger.error('Error getting client by id', { data: { error, id } });
    throw error instanceof Error ? error : new Error('Error al obtener el cliente');
  }
}

export interface CreateClientInput {
  name: string;
  taxId?: string;
  email?: string;
  phone?: string;
  address?: string;
  contactId?: string; // Para vincular un contacto existente
  contact?: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    position?: string;
  };
  // Campos comerciales (opcionales)
  taxCondition?: 'RESPONSABLE_INSCRIPTO' | 'MONOTRIBUTISTA' | 'EXENTO' | 'CONSUMIDOR_FINAL';
  paymentTermDays?: number;
  creditLimit?: number;
  priceListId?: string;
  defaultAccountId?: string;
}

/**
 * Crea un nuevo cliente
 */
export async function createClient(input: CreateClientInput) {
  await checkPermission('commercial.clients', 'create', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Contacto nuevo: se crea como principal. Contacto existente: se vincula al terminar.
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

    const client = await prisma.contractor.create({
      data: {
        companyId,
        name: input.name,
        taxId: input.taxId || null,
        email: input.email || null,
        phone: input.phone || null,
        address: input.address || null,
        // Campos comerciales
        taxCondition: input.taxCondition,
        paymentTermDays: input.paymentTermDays,
        creditLimit: input.creditLimit,
        priceListId: input.priceListId,
        defaultAccountId: input.defaultAccountId,
        contacts: contactData,
      },
      select: { id: true },
    });

    if (input.contactId) {
      await prisma.contact.update({
        where: { id: input.contactId },
        data: { contractorId: client.id, isPrimary: true },
      });
    }

    revalidatePath('/dashboard/company/commercial/clients');
    revalidatePath('/dashboard/company/commercial/contacts');
    return client;
  } catch (error) {
    // Sin `input` ni el error completo: traen nombre, CUIT y contacto del cliente.
    logger.error('Error creating client', { data: { companyId, error: describeError(error) } });
    throw new Error('Error al crear el cliente');
  }
}

export interface UpdateClientInput extends Partial<CreateClientInput> {
  unlinkContact?: boolean; // Para desvincular el contacto actual
}

/**
 * Actualiza un cliente existente
 */
export async function updateClient(id: string, input: UpdateClientInput) {
  await checkPermission('commercial.clients', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    // Verificar que el cliente pertenece a la empresa
    const existing = await prisma.contractor.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        contacts: {
          where: { isActive: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!existing) throw new Error('Cliente no encontrado');

    const primaryContact = existing.contacts[0] ?? null;

    // El contacto principal es el que ven las pantallas; los demás quedan intactos
    if (input.unlinkContact && primaryContact) {
      // Desvincular el principal (solo desvincula, no elimina)
      await prisma.contact.update({
        where: { id: primaryContact.id },
        data: { contractorId: null, isPrimary: false },
      });
    } else if (input.contactId) {
      // Vincular un contacto existente diferente como principal
      if (primaryContact && primaryContact.id !== input.contactId) {
        await prisma.contact.update({
          where: { id: primaryContact.id },
          data: { contractorId: null, isPrimary: false },
        });
      }
      await prisma.contact.update({
        where: { id: input.contactId },
        data: { contractorId: id, isPrimary: true },
      });
    } else if (input.contact) {
      // Crear o actualizar el contacto principal inline
      if (primaryContact) {
        await prisma.contact.update({
          where: { id: primaryContact.id },
          data: {
            firstName: input.contact.firstName,
            lastName: input.contact.lastName,
            email: input.contact.email || null,
            phone: input.contact.phone || null,
            position: input.contact.position || null,
          },
        });
      } else {
        await prisma.contact.create({
          data: {
            companyId,
            firstName: input.contact.firstName,
            lastName: input.contact.lastName,
            email: input.contact.email || null,
            phone: input.contact.phone || null,
            position: input.contact.position || null,
            contractorId: id,
            isPrimary: true,
          },
        });
      }
    }

    const client = await prisma.contractor.update({
      where: { id },
      data: {
        name: input.name,
        taxId: input.taxId || null,
        email: input.email || null,
        phone: input.phone || null,
        address: input.address || null,
        // Campos comerciales
        ...(input.taxCondition !== undefined && { taxCondition: input.taxCondition }),
        ...(input.paymentTermDays !== undefined && { paymentTermDays: input.paymentTermDays }),
        ...(input.creditLimit !== undefined && { creditLimit: input.creditLimit }),
        ...(input.priceListId !== undefined && { priceListId: input.priceListId }),
        ...(input.defaultAccountId !== undefined && { defaultAccountId: input.defaultAccountId }),
      },
      select: { id: true },
    });

    revalidatePath('/dashboard/company/commercial/clients');
    revalidatePath('/dashboard/company/commercial/contacts');
    revalidatePath(`/dashboard/company/commercial/clients/${id}`);
    return client;
  } catch (error) {
    logger.error('Error updating client', { data: { error, id, input } });
    throw error instanceof Error ? error : new Error('Error al actualizar el cliente');
  }
}

/**
 * Da de baja a un cliente
 */
export async function deactivateClient(id: string, reason?: string) {
  await checkPermission('commercial.clients', 'delete', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const existing = await prisma.contractor.findFirst({
      where: { id, companyId },
      select: { id: true },
    });

    if (!existing) throw new Error('Cliente no encontrado');

    await prisma.contractor.update({
      where: { id },
      data: {
        isActive: false,
        terminationDate: new Date(),
        reasonForTermination: reason || null,
      },
    });

    revalidatePath('/dashboard/company/commercial/clients');
    return { success: true };
  } catch (error) {
    logger.error('Error deactivating client', { data: { error, id } });
    throw error instanceof Error ? error : new Error('Error al dar de baja el cliente');
  }
}

/**
 * Reactiva un cliente
 */
export async function reactivateClient(id: string) {
  await checkPermission('commercial.clients', 'update', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  try {
    const existing = await prisma.contractor.findFirst({
      where: { id, companyId },
      select: { id: true },
    });

    if (!existing) throw new Error('Cliente no encontrado');

    await prisma.contractor.update({
      where: { id },
      data: {
        isActive: true,
        terminationDate: null,
        reasonForTermination: null,
      },
    });

    revalidatePath('/dashboard/company/commercial/clients');
    return { success: true };
  } catch (error) {
    logger.error('Error reactivating client', { data: { error, id } });
    throw error instanceof Error ? error : new Error('Error al reactivar el cliente');
  }
}

/**
 * Obtiene contactos disponibles (sin asignar a cliente ni lead)
 */
export async function getAvailableContacts(currentContactId?: string) {
  await checkPermission('commercial.clients', 'view', { redirect: true });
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
    logger.error('Error getting available contacts', { data: { error } });
    return [];
  }
}

// ============================================
// Facet Counts
// ============================================

export async function getClientFacetCounts() {
  await checkPermission('commercial.clients', 'view', { redirect: true });
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');

  const isActiveCounts = await prisma.contractor.groupBy({
    by: ['isActive'],
    where: { companyId },
    _count: { isActive: true },
  });

  return {
    isActive: Object.fromEntries(
      isActiveCounts.map((c) => [String(c.isActive), c._count.isActive])
    ),
  };
}

// Tipos inferidos
export type ClientListItem = Awaited<ReturnType<typeof getClients>>['data'][number];
export type ClientData = Awaited<ReturnType<typeof getClientById>>;
export type AvailableContact = Awaited<ReturnType<typeof getAvailableContacts>>[number];
