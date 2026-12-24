'use server';

import { revalidatePath } from 'next/cache';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';
import { deleteFile, getPublicUrl, uploadFile } from '@/shared/lib/storage';
import { type ActionResult, UserFacingError, toActionResult } from '@/shared/utils/action-result';

import { AVATAR_EXTENSIONS, detectAvatarType } from './avatar-file';
import { AVATAR_MAX_BYTES } from './constants';
import { type ProfileNameInput, profileNameSchema } from './schema';

const PROFILE_PATH = '/dashboard/profile';

/** El perfil es siempre el del usuario de la sesión: no hay permisos de rol, solo sesión. */
async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new UserFacingError('Tu sesión venció. Volvé a iniciar sesión');
  return userId;
}

function run<T>(fn: () => Promise<T>, fallback: string, action: string): Promise<ActionResult<T>> {
  return toActionResult(fn, fallback, (error) =>
    logger.error(`Error en la acción de perfil ${action}`, { data: { error } })
  );
}

/** Borra la foto anterior; si falla solo queda registrado (la nueva ya está guardada). */
async function deleteOldAvatar(key: string | null) {
  if (!key) return;
  try {
    await deleteFile(key);
  } catch (error) {
    logger.warn('No se pudo borrar el avatar anterior', { data: { key, error } });
  }
}

export async function updateProfileName(input: ProfileNameInput): Promise<ActionResult<void>> {
  return run(
    async () => {
      const userId = await requireUserId();
      const parsed = profileNameSchema.safeParse(input);
      if (!parsed.success) throw new UserFacingError(parsed.error.issues[0]?.message ?? 'Datos inválidos');
      const { firstName, lastName } = parsed.data;

      await prisma.user.update({
        where: { id: userId },
        data: { firstName, lastName, name: `${firstName} ${lastName}` },
      });
      revalidatePath(PROFILE_PATH);
    },
    'No se pudieron guardar tus datos',
    'updateProfileName'
  );
}

export async function uploadProfileAvatar(formData: FormData): Promise<ActionResult<{ imageUrl: string }>> {
  return run(
    async () => {
      const userId = await requireUserId();
      const file = formData.get('file');
      if (!(file instanceof File)) throw new UserFacingError('Elegí una imagen');
      if (file.size > AVATAR_MAX_BYTES) throw new UserFacingError('La imagen no puede superar los 5 MB');
      // El tipo y la extensión salen del contenido: /api/storage sirve el archivo según la extensión
      const buffer = Buffer.from(await file.arrayBuffer());
      const type = detectAvatarType(buffer);
      if (!type) throw new UserFacingError('Usá una imagen JPG, PNG o WebP');

      const previous = await prisma.user.findUnique({ where: { id: userId }, select: { imageKey: true } });
      const { key } = await uploadFile(buffer, `avatar.${AVATAR_EXTENSIONS[type]}`, {
        folder: `users/${userId}/avatar`,
        contentType: type,
      });
      const imageUrl = getPublicUrl(key);

      // image la lee el menú (sesión); imageUrl, las pantallas de Usuarios y Auditoría
      await prisma.user.update({ where: { id: userId }, data: { imageKey: key, image: imageUrl, imageUrl } });
      await deleteOldAvatar(previous?.imageKey ?? null);
      revalidatePath(PROFILE_PATH);
      return { imageUrl };
    },
    'No se pudo subir la foto',
    'uploadProfileAvatar'
  );
}

export async function removeProfileAvatar(): Promise<ActionResult<void>> {
  return run(
    async () => {
      const userId = await requireUserId();
      const previous = await prisma.user.findUnique({ where: { id: userId }, select: { imageKey: true } });

      await prisma.user.update({ where: { id: userId }, data: { imageKey: null, image: null, imageUrl: null } });
      await deleteOldAvatar(previous?.imageKey ?? null);
      revalidatePath(PROFILE_PATH);
    },
    'No se pudo quitar la foto',
    'removeProfileAvatar'
  );
}
