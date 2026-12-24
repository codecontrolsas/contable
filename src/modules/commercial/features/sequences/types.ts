import type { CrmSequenceAction, CrmSequenceTrigger } from '@/generated/prisma/enums';

export type SequenceListItem = {
  id: string;
  name: string;
  trigger: CrmSequenceTrigger;
  autoStart: boolean;
  isActive: boolean;
  steps: { action: CrmSequenceAction; description: string; offsetDays: number }[];
  /** Cuántas veces está en curso ahora */
  activeRuns: number;
};

/** Secuencia que se puede arrancar a mano. */
export type StartableSequence = { id: string; name: string };

export type ActiveRun = { id: string; sequenceName: string; step: number; total: number };
