import { z } from 'zod';

/** Reglas de una contraseña nueva: las mismas en el alta, al restablecerla y al cambiarla desde el perfil. */
export const newPasswordSchema = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(128, 'Máximo 128 caracteres')
  .regex(/[A-Z]/, 'Debe contener al menos una mayúscula')
  .regex(/[0-9]/, 'Debe contener al menos un número');
