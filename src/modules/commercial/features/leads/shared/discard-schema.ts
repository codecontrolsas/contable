import { z } from 'zod';

export const discardLeadSchema = z
  .object({
    reason: z.enum(['PRICE', 'COMPETITOR', 'NO_BUDGET', 'NO_RESPONSE', 'OTHER'], { error: 'Indicá el motivo del descarte' }),
    note: z.string().trim().max(500, 'La nota admite hasta 500 caracteres').optional(),
  })
  .refine((v) => v.reason !== 'OTHER' || !!v.note, { path: ['note'], message: 'Contanos el motivo' });

export type DiscardLeadInput = z.infer<typeof discardLeadSchema>;
