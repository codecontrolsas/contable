import { z } from 'zod';
import moment from 'moment';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
  .refine((v) => moment(v, 'YYYY-MM-DD', true).isValid(), 'Fecha inválida');

const stageSchema = z.enum(['CONTACT', 'QUOTE_SENT', 'NEGOTIATION', 'WON', 'LOST']);

export const opportunityInputSchema = z.object({
  name: z.string().trim().min(1, 'Ingresá el nombre').max(200),
  amount: z.number().min(0, 'El monto no puede ser negativo').nullish(),
  currency: z.enum(['ARS', 'USD', 'EUR', 'GBP']),
  expectedCloseDate: dateKeySchema.nullish(),
});

export const stageChangeSchema = z
  .object({
    stage: stageSchema,
    fromStage: stageSchema,
    lossReason: z.enum(['PRICE', 'COMPETITOR', 'NO_BUDGET', 'NO_RESPONSE', 'OTHER']).optional(),
    lossNote: z.string().trim().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.stage === v.fromStage) {
      ctx.addIssue({ code: 'custom', path: ['stage'], message: 'La oportunidad ya está en esa etapa' });
    }
    if (v.stage !== 'LOST') return;
    if (!v.lossReason) ctx.addIssue({ code: 'custom', path: ['lossReason'], message: 'Indicá el motivo de la pérdida' });
    else if (v.lossReason === 'OTHER' && !v.lossNote) {
      ctx.addIssue({ code: 'custom', path: ['lossNote'], message: 'Contanos el motivo' });
    }
  });

export type OpportunityInput = z.infer<typeof opportunityInputSchema>;
export type StageChangeInput = z.infer<typeof stageChangeSchema>;
