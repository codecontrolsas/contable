import { z } from 'zod';
import moment from 'moment';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
  .refine((v) => moment(v, 'YYYY-MM-DD', true).isValid(), 'Fecha inválida');

export const subscriptionEndDateSchema = dateKeySchema;

export const subscriptionInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Ingresá el nombre').max(200),
    amount: z.number().min(0, 'El monto no puede ser negativo'),
    currency: z.enum(['ARS', 'USD', 'EUR', 'GBP']),
    startDate: dateKeySchema,
    endDate: dateKeySchema,
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.endDate > v.startDate, {
    path: ['endDate'],
    message: 'El vencimiento debe ser posterior al inicio',
  });

export type SubscriptionInput = z.infer<typeof subscriptionInputSchema>;
