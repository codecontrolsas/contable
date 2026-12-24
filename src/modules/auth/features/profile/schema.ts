import { z } from 'zod';

import { newPasswordSchema } from '../../shared/password';

export const profileNameSchema = z.object({
  firstName: z.string().trim().min(1, 'Requerido').max(100, 'Máximo 100 caracteres'),
  lastName: z.string().trim().min(1, 'Requerido').max(100, 'Máximo 100 caracteres'),
});
export type ProfileNameInput = z.infer<typeof profileNameSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Ingresá tu contraseña actual'),
    newPassword: newPasswordSchema,
    confirmPassword: z.string(),
    revokeOtherSessions: z.boolean(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden',
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ['newPassword'],
    message: 'La contraseña nueva tiene que ser distinta de la actual',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
