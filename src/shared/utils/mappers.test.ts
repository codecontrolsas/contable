import { describe, expect, it } from 'vitest';
import {
  CrmLossReason,
  CrmOpportunityStage,
  CrmSequenceAction,
  CrmSequenceRunStatus,
  CrmSequenceStopReason,
  CrmSequenceTrigger,
  CrmSubscriptionStatus,
  CrmSystemEvent,
} from '@/generated/prisma/enums';
import {
  crmSystemEventLabels,
  lossReasonLabels,
  opportunityStageLabels,
  sequenceActionLabels,
  sequenceRunStatusLabels,
  sequenceStopReasonLabels,
  sequenceTriggerLabels,
  subscriptionStatusLabels,
} from './mappers';

describe('etiquetas de oportunidades', () => {
  it('traduce etapas y motivos de pérdida', () => {
    expect(opportunityStageLabels.QUOTE_SENT).toBe('Presupuesto enviado');
    expect(lossReasonLabels.NO_BUDGET).toBe('Sin presupuesto del cliente');
  });

  it('cubre todos los valores de los enums', () => {
    expect(Object.keys(opportunityStageLabels).sort()).toEqual(Object.values(CrmOpportunityStage).sort());
    expect(Object.keys(lossReasonLabels).sort()).toEqual(Object.values(CrmLossReason).sort());
    expect(Object.keys(crmSystemEventLabels).sort()).toEqual(Object.values(CrmSystemEvent).sort());
  });
});

describe('etiquetas de secuencias y abonos', () => {
  it('traduce las acciones de un paso', () => {
    expect(sequenceActionLabels.CALL).toBe('Llamar');
    expect(sequenceActionLabels.EMAIL).toBe('Mail');
    expect(subscriptionStatusLabels.CANCELLED).toBe('Dado de baja');
  });

  it('cubre todos los valores de los enums nuevos', () => {
    const sorted = (o: object) => Object.keys(o).sort();
    expect(sorted(sequenceTriggerLabels)).toEqual(Object.values(CrmSequenceTrigger).sort());
    expect(sorted(sequenceActionLabels)).toEqual(Object.values(CrmSequenceAction).sort());
    expect(sorted(sequenceRunStatusLabels)).toEqual(Object.values(CrmSequenceRunStatus).sort());
    expect(sorted(sequenceStopReasonLabels)).toEqual(Object.values(CrmSequenceStopReason).sort());
    expect(sorted(subscriptionStatusLabels)).toEqual(Object.values(CrmSubscriptionStatus).sort());
  });
});
