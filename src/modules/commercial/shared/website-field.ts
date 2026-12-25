import { z } from 'zod';

import { UserFacingError } from '@/shared/utils/action-result';
import { normalizeWebsite } from '@/shared/utils/website';

const INVALID_WEBSITE = 'Sitio web inválido';

/** Campo opcional de los formularios de lead y cliente. */
export const websiteSchema = z
  .string()
  .optional()
  .refine((v) => normalizeWebsite(v) !== undefined, INVALID_WEBSITE);

/** Valor a guardar; el servidor no confía en la validación del formulario. */
export function websiteForSave(value: string | undefined): string | null {
  const website = normalizeWebsite(value);
  if (website === undefined) throw new UserFacingError(INVALID_WEBSITE);
  return website;
}
