import moment from 'moment';

import type { CrmSequenceAction } from '@/generated/prisma/enums';
import { sequenceActionLabels } from '@/shared/utils/mappers';

/** Texto del toast al cumplir un compromiso: avisa el próximo paso si era parte de una secuencia. */
export const completedMessage = (data: { nextStep: { dueDate: string; action: CrmSequenceAction } | null }): string =>
  data.nextStep
    ? `Compromiso cumplido · próximo paso: ${sequenceActionLabels[data.nextStep.action]} el ${moment(data.nextStep.dueDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}`
    : 'Compromiso cumplido';
