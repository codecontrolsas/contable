import { z } from 'zod';

export const SEQUENCE_MAX_STEPS = 10;

export const sequenceStepSchema = z.object({
  action: z.enum(['CALL', 'WHATSAPP', 'EMAIL', 'MEETING', 'REMINDER']),
  description: z.string().trim().min(1, 'Ingresá la descripción del paso').max(200, 'Máximo 200 caracteres'),
  offsetDays: z.number('Ingresá los días').int('Tiene que ser un número entero').min(0, 'Mínimo 0').max(365, 'Máximo 365'),
});

export const sequenceInputSchema = z.object({
  name: z.string().trim().min(1, 'Ingresá el nombre').max(100, 'Máximo 100 caracteres'),
  trigger: z.enum(['MANUAL', 'QUOTE_SENT', 'LEAD_CREATED', 'RENEWAL']),
  autoStart: z.boolean(),
  isActive: z.boolean(),
  steps: z
    .array(sequenceStepSchema)
    .min(1, 'Agregá al menos un paso')
    .max(SEQUENCE_MAX_STEPS, `Máximo ${SEQUENCE_MAX_STEPS} pasos`),
});

export type SequenceInput = z.infer<typeof sequenceInputSchema>;
export type SequenceStepInput = z.infer<typeof sequenceStepSchema>;
