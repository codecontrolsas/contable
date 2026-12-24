import { z } from 'zod';

import { newPasswordSchema } from '../../shared/password';

export const signUpSchema = z.object({
  email: z.string().email('Email inválido'),
  password: newPasswordSchema,
  firstName: z.string().min(1, 'Requerido').max(100),
  lastName: z.string().min(1, 'Requerido').max(100),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
