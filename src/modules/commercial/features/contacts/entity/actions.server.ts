'use server';

import { revalidatePath } from 'next/cache';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds, targetWhere } from '@/modules/commercial/shared/followup/target.server';
import { followupResult, requireCompanyId, rethrowFollowupError } from '@/modules/commercial/features/followup/helpers.server';
import { entityContactSchema, type EntityContact, type EntityContactInput } from './validators';

const contactSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  position: true,
  isPrimary: true,
} as const;

type Owner = { leadId: string | null; contractorId: string | null };

const ownerWhere = (owner: Owner) =>
  owner.contractorId ? { contractorId: owner.contractorId } : { leadId: owner.leadId as string };

const revalidateContacts = (owner: Owner) => {
  if (owner.leadId) revalidatePath(`/dashboard/company/commercial/leads/${owner.leadId}`);
  if (owner.contractorId) revalidatePath(`/dashboard/company/commercial/clients/${owner.contractorId}`);
  revalidatePath('/dashboard/company/commercial/contacts');
};

/** Contacto activo de la empresa activa, con la empresa (lead o cliente) a la que pertenece. */
const findOwned = async (id: string, companyId: string) => {
  const contact = await prisma.contact.findFirst({
    where: { id, companyId, isActive: true },
    select: { id: true, leadId: true, contractorId: true, isPrimary: true },
  });
  if (!contact || (!contact.leadId && !contact.contractorId)) throw new UserFacingError('Contacto no encontrado');
  return contact;
};

/** Contactos activos del lead o cliente; el principal primero. */
export async function getEntityContacts(target: FollowupTarget): Promise<EntityContact[]> {
  await checkPermission('commercial.contacts', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    await resolveTargetIds(prisma, companyId, target);
    return await prisma.contact.findMany({
      where: { companyId, isActive: true, ...targetWhere(target) },
      select: contactSelect,
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener los contactos', { target });
  }
}

/** Agrega un contacto. El primero de la empresa queda como principal aunque no se pida. */
export async function addEntityContact(target: FollowupTarget, input: EntityContactInput): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.contacts', 'create', { redirect: true });
  return followupResult(async () => {
    const data = entityContactSchema.parse(input);
    const companyId = await requireCompanyId();
    const ids = await resolveTargetIds(prisma, companyId, target);
    const where = { companyId, isActive: true, ...targetWhere(target) };
    const { isPrimary: wantsPrimary, ...fields } = data;

    const created = await prisma.$transaction(async (tx) => {
      const isFirst = (await tx.contact.count({ where })) === 0;
      const isPrimary = !!wantsPrimary || isFirst;
      if (isPrimary && !isFirst) {
        await tx.contact.updateMany({ where: { ...where, isPrimary: true }, data: { isPrimary: false } });
      }
      return tx.contact.create({
        data: { ...fields, companyId, ...targetWhere(target), isPrimary },
        select: { id: true },
      });
    });
    revalidateContacts(ids);
    return created;
  }, 'Error al agregar el contacto', { target });
}

/** Edita los datos de un contacto (no cambia cuál es el principal). */
export async function updateEntityContact(id: string, input: EntityContactInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.contacts', 'update', { redirect: true });
  return followupResult(async () => {
    const data = entityContactSchema.omit({ isPrimary: true }).parse(input);
    const companyId = await requireCompanyId();
    const contact = await findOwned(id, companyId);
    await prisma.contact.update({
      where: { id: contact.id },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email ?? null,
        phone: data.phone ?? null,
        position: data.position ?? null,
      },
    });
    revalidateContacts(contact);
  }, 'Error al actualizar el contacto', { id });
}

/** Marca un contacto como principal y desmarca a los demás de su empresa. */
export async function setPrimaryContact(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.contacts', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const contact = await findOwned(id, companyId);
    await prisma.$transaction(async (tx) => {
      await tx.contact.updateMany({
        where: { companyId, isActive: true, ...ownerWhere(contact), id: { not: contact.id } },
        data: { isPrimary: false },
      });
      await tx.contact.update({ where: { id: contact.id }, data: { isPrimary: true } });
    });
    revalidateContacts(contact);
  }, 'Error al cambiar el contacto principal', { id });
}

/** Deja el contacto sin vínculo. Si era el principal, el más antiguo que quede lo reemplaza. */
export async function unlinkEntityContact(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.contacts', 'delete', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const contact = await findOwned(id, companyId);
    await prisma.$transaction(async (tx) => {
      await tx.contact.update({
        where: { id: contact.id },
        data: { leadId: null, contractorId: null, isPrimary: false },
      });
      if (!contact.isPrimary) return;
      const next = await tx.contact.findFirst({
        where: { companyId, isActive: true, ...ownerWhere(contact), id: { not: contact.id } },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (next) await tx.contact.update({ where: { id: next.id }, data: { isPrimary: true } });
    });
    revalidateContacts(contact);
  }, 'Error al desvincular el contacto', { id });
}
