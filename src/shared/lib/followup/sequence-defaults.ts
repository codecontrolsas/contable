import type { CrmSequenceAction, CrmSequenceTrigger } from '@/generated/prisma/enums';

export type DefaultSequence = {
  name: string;
  trigger: CrmSequenceTrigger;
  autoStart: boolean;
  steps: { action: CrmSequenceAction; description: string; offsetDays: number }[];
};

/**
 * Secuencias de entrada que se crean por empresa. La migración
 * 20261224140000_crm_sequences_subscriptions las replica en SQL para las empresas existentes.
 * Offsets: días después del disparador; en "Renovación de abono", días antes del vencimiento.
 */
export const DEFAULT_SEQUENCES: DefaultSequence[] = [
  {
    name: 'Presupuesto enviado',
    trigger: 'QUOTE_SENT',
    autoStart: true,
    steps: [
      { action: 'CALL', description: 'Confirmar que recibió el presupuesto', offsetDays: 3 },
      { action: 'WHATSAPP', description: 'Consultar si tiene dudas', offsetDays: 4 },
      { action: 'CALL', description: 'Cerrar o conocer el motivo', offsetDays: 7 },
    ],
  },
  {
    name: 'Lead nuevo',
    trigger: 'LEAD_CREATED',
    autoStart: false,
    steps: [
      { action: 'CALL', description: 'Llamada de presentación', offsetDays: 0 },
      { action: 'EMAIL', description: 'Enviar información', offsetDays: 2 },
      { action: 'CALL', description: 'Llamar para seguir', offsetDays: 5 },
    ],
  },
  {
    name: 'Renovación de abono',
    trigger: 'RENEWAL',
    autoStart: true,
    steps: [
      { action: 'REMINDER', description: 'Avisar al cliente que se acerca la renovación', offsetDays: 30 },
      { action: 'EMAIL', description: 'Enviar propuesta/presupuesto con el nuevo precio', offsetDays: 15 },
      { action: 'CALL', description: 'Confirmar la renovación', offsetDays: 5 },
    ],
  },
];
