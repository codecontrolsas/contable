import { describe, expect, it } from 'vitest';

import { buildFollowupFilterWhere } from './followup-filter';

const today = new Date('2026-12-23T00:00:00.000Z');
const overdue = { crmCommitments: { some: { status: 'PENDING', party: 'US', dueDate: { lt: today } } } };
const none = {
  status: { in: ['NEW', 'CONTACTED', 'NEGOTIATING'] },
  crmCommitments: { none: { status: 'PENDING', party: 'US' } },
};

describe('buildFollowupFilterWhere', () => {
  it('overdue: leads con un compromiso nuestro pendiente y vencido', () => {
    expect(buildFollowupFilterWhere(['overdue'], today)).toEqual(overdue);
  });

  it('none: leads activos sin compromiso nuestro pendiente', () => {
    expect(buildFollowupFilterWhere(['none'], today)).toEqual(none);
  });

  it('ambos: une las dos condiciones con OR', () => {
    expect(buildFollowupFilterWhere(['overdue', 'none'], today)).toEqual({ OR: [overdue, none] });
  });

  it('sin valores conocidos no filtra', () => {
    expect(buildFollowupFilterWhere([], today)).toEqual({});
    expect(buildFollowupFilterWhere(['otro'], today)).toEqual({});
  });
});
