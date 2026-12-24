import { z } from 'zod';
import moment from 'moment';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
  .refine((v) => moment(v, 'YYYY-MM-DD', true).isValid(), 'Fecha inválida');

export const commitmentInputSchema = z.object({
  description: z.string().trim().min(1, 'Ingresá la descripción').max(200),
  party: z.enum(['US', 'THEM']),
  dueDate: dateKeySchema,
  contactId: z.uuid().optional(),
});

export const activityInputSchema = z.object({
  type: z.enum(['CALL', 'MEETING', 'VISIT', 'EMAIL', 'WHATSAPP', 'NOTE']),
  occurredAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Fecha inválida'),
  summary: z.string().trim().min(1, 'Ingresá un resumen').max(200),
  agreements: z.string().trim().max(2000).optional(),
  contactId: z.uuid().optional(),
  commitment: commitmentInputSchema.optional(),
});

export const emailInputSchema = z.object({
  contactId: z.uuid().optional(),
  toEmail: z.union([z.email(), z.literal('')]).optional(),
  subject: z.string().trim().min(1, 'Ingresá el asunto').max(300),
  body: z.string().min(1, 'Ingresá el cuerpo').max(20000),
  sendOn: dateKeySchema.optional(),
  quoteId: z.uuid().optional(),
});

export const followUpDateSchema = dateKeySchema.nullable();
export const replySummarySchema = z.string().trim().max(2000).nullable();

export type ActivityInput = z.infer<typeof activityInputSchema>;
export type CommitmentInput = z.infer<typeof commitmentInputSchema>;
export type EmailInput = z.infer<typeof emailInputSchema>;
