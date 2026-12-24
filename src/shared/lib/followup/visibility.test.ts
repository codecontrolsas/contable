import { describe, expect, it } from 'vitest';
import { visibleFollowupWhere } from './visibility';

describe('visibleFollowupWhere', () => {
  it('deja los pendientes de clientes y de leads activos; oculta rechazados, inactivos y eliminados', () => {
    expect(visibleFollowupWhere()).toEqual({
      OR: [
        { contractorId: { not: null } },
        { lead: { isActive: true, status: { in: ['NEW', 'CONTACTED', 'NEGOTIATING'] } } },
      ],
    });
  });
});
