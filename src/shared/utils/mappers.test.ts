import { describe, expect, it } from 'vitest';
import { CrmLossReason, CrmOpportunityStage, CrmSystemEvent } from '@/generated/prisma/enums';
import { crmSystemEventLabels, lossReasonLabels, opportunityStageLabels } from './mappers';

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
