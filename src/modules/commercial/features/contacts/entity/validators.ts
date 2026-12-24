import { z } from 'zod';

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

export const entityContactSchema = z.object({
  firstName: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres'),
  lastName: z.string().trim().min(2, 'El apellido debe tener al menos 2 caracteres'),
  email: z.string().trim().email('Email inválido').optional().or(z.literal('')).transform((value) => value || undefined),
  phone: optionalText,
  position: optionalText,
  isPrimary: z.boolean().optional(),
});

export type EntityContactInput = z.input<typeof entityContactSchema>;

export type EntityContact = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  position: string | null;
  isPrimary: boolean;
};
