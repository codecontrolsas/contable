import { z } from 'zod';

import { newPasswordSchema } from '../../shared/password';

export const requestSchema = z.object({
  email: z.string().email('Email inválido'),
});
export type RequestInput = z.infer<typeof requestSchema>;

export const confirmSchema = z
  .object({
    password: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden',
  });
export type ConfirmInput = z.infer<typeof confirmSchema>;
