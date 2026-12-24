import { describe, expect, it } from 'vitest';

import { MODULE_LABELS } from '@/shared/lib/permissions/constants';

import { getParentActivatableModule } from './constants';

describe('permiso commercial.followup', () => {
  it('pertenece al módulo activable commercial', () => {
    expect(getParentActivatableModule('commercial.followup')).toBe('commercial');
  });

  it('se muestra como "Seguimiento"', () => {
    expect(MODULE_LABELS['commercial.followup']).toBe('Seguimiento');
  });
});
