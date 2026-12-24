import 'server-only';

import { UserFacingError } from '@/shared/utils/action-result';
import type { FollowupDb } from './types';

/** Lead o cliente dueño de un contacto. Si vienen los dos, manda el cliente (igual que en el resto de las pantallas). */
export type ContactOwner = { leadId?: string | null; contractorId?: string | null };

const ownerWhere = (owner: ContactOwner) =>
  owner.contractorId ? { contractorId: owner.contractorId } : { leadId: owner.leadId as string };

const hasOwner = (owner: ContactOwner) => !!(owner.contractorId || owner.leadId);

/** Marca como principal al contacto activo más antiguo de la empresa (lead/cliente), sin contar `excludeId`. */
export async function promoteOldestContact(
  db: FollowupDb,
  input: { companyId: string; owner: ContactOwner; excludeId: string }
): Promise<void> {
  if (!hasOwner(input.owner)) return;
  const next = await db.contact.findFirst({
    where: {
      companyId: input.companyId,
      isActive: true,
      ...ownerWhere(input.owner),
      id: { not: input.excludeId },
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (next) await db.contact.update({ where: { id: next.id }, data: { isPrimary: true } });
}

/** Contacto activo de la empresa activa; error de usuario si no existe o es de otra empresa. */
async function findCompanyContact(db: FollowupDb, companyId: string, contactId: string) {
  const contact = await db.contact.findFirst({
    where: { id: contactId, companyId, isActive: true },
    select: { id: true, leadId: true, contractorId: true, isPrimary: true },
  });
  if (!contact) throw new UserFacingError('Contacto no encontrado');
  return contact;
}

/**
 * Vincula un contacto existente a un lead o cliente. Debe correr dentro de una transacción.
 * El contacto deja de ser principal; si era principal de su empresa anterior, allí lo reemplaza el más antiguo.
 * En la empresa nueva queda principal si `primary` es 'force' (desmarca a los demás) o si es 'ifNone'
 * y no hay otro principal activo.
 */
export async function linkContactToOwner(
  db: FollowupDb,
  input: { companyId: string; contactId: string; owner: ContactOwner; primary: 'ifNone' | 'force' }
): Promise<void> {
  const { companyId, contactId, owner } = input;
  const contact = await findCompanyContact(db, companyId, contactId);
  await db.contact.update({
    where: { id: contactId },
    data: {
      leadId: owner.leadId ?? null,
      contractorId: owner.contractorId ?? null,
      isPrimary: false,
    },
  });
  if (contact.isPrimary)
    await promoteOldestContact(db, { companyId, owner: contact, excludeId: contactId });
  if (!hasOwner(owner)) return;

  const scope = { companyId, isActive: true, ...ownerWhere(owner) };
  if (input.primary === 'force') {
    await db.contact.updateMany({
      where: { ...scope, id: { not: contactId } },
      data: { isPrimary: false },
    });
  } else {
    const otherPrimary = await db.contact.count({
      where: { ...scope, isPrimary: true, id: { not: contactId } },
    });
    if (otherPrimary > 0) return;
  }
  await db.contact.update({ where: { id: contactId }, data: { isPrimary: true } });
}

/** Deja el contacto sin vínculo. Si era el principal, el más antiguo que quede en su empresa lo reemplaza. */
export async function unlinkContactFromOwner(
  db: FollowupDb,
  input: { companyId: string; contactId: string }
): Promise<void> {
  const contact = await findCompanyContact(db, input.companyId, input.contactId);
  await db.contact.update({
    where: { id: contact.id },
    data: { leadId: null, contractorId: null, isPrimary: false },
  });
  if (contact.isPrimary)
    await promoteOldestContact(db, {
      companyId: input.companyId,
      owner: contact,
      excludeId: contact.id,
    });
}

export type ContactFormInput = {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  position?: string;
};

/**
 * Aplica a un lead o cliente existente lo que pide su formulario sobre el contacto principal:
 * desvincularlo (el siguiente lo reemplaza), vincular otro contacto existente como principal
 * o crear/editar el principal con los datos del formulario. Debe correr dentro de una transacción.
 */
export async function applyEntityContactChanges(
  db: FollowupDb,
  input: {
    companyId: string;
    owner: ContactOwner;
    currentPrimaryId: string | null;
    unlinkContact?: boolean;
    contactId?: string;
    contact?: ContactFormInput;
  }
): Promise<void> {
  const { companyId, owner, currentPrimaryId } = input;
  if (input.unlinkContact && currentPrimaryId) {
    await unlinkContactFromOwner(db, { companyId, contactId: currentPrimaryId });
  } else if (input.contactId) {
    if (input.contactId === currentPrimaryId) return;
    // Primero el elegido (desmarca al anterior), después se suelta al anterior: así no se promueve a nadie de más
    await linkContactToOwner(db, {
      companyId,
      contactId: input.contactId,
      owner,
      primary: 'force',
    });
    if (currentPrimaryId)
      await unlinkContactFromOwner(db, { companyId, contactId: currentPrimaryId });
  } else if (input.contact) {
    const fields = {
      firstName: input.contact.firstName,
      lastName: input.contact.lastName,
      email: input.contact.email || null,
      phone: input.contact.phone || null,
      position: input.contact.position || null,
    };
    if (currentPrimaryId) {
      await db.contact.update({ where: { id: currentPrimaryId }, data: fields });
    } else {
      await db.contact.create({
        data: {
          companyId,
          ...fields,
          leadId: owner.leadId ?? null,
          contractorId: owner.contractorId ?? null,
          isPrimary: true,
        },
      });
    }
  }
}
