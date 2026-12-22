import { describe, expect, it } from 'vitest';

import { inferTaxConditionFromPadron } from './padron-mapping';

describe('inferTaxConditionFromPadron', () => {
  it('con datosMonotributo es MONOTRIBUTISTA', () => {
    expect(inferTaxConditionFromPadron({ datosMonotributo: { categoria: 'C' } })).toBe('MONOTRIBUTISTA');
  });

  it('con impuesto 30 (IVA) es RESPONSABLE_INSCRIPTO', () => {
    expect(
      inferTaxConditionFromPadron({ datosRegimenGeneral: { impuesto: [{ idImpuesto: 30 }] } })
    ).toBe('RESPONSABLE_INSCRIPTO');
  });

  it('un impuesto suelto (objeto, no array) también se reconoce', () => {
    expect(
      inferTaxConditionFromPadron({
        datosRegimenGeneral: { impuesto: { idImpuesto: 30 } as unknown as Array<{ idImpuesto?: number }> },
      })
    ).toBe('RESPONSABLE_INSCRIPTO');
  });

  it('con impuesto 32 (IVA exento) es EXENTO', () => {
    expect(
      inferTaxConditionFromPadron({ datosRegimenGeneral: { impuesto: [{ idImpuesto: 32 }] } })
    ).toBe('EXENTO');
  });

  it('sin ninguno es CONSUMIDOR_FINAL', () => {
    expect(inferTaxConditionFromPadron({})).toBe('CONSUMIDOR_FINAL');
    expect(inferTaxConditionFromPadron({ datosMonotributo: {} })).toBe('CONSUMIDOR_FINAL');
  });
});
