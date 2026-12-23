import { describe, expect, it } from 'vitest';
import { resolveDraftNumbering } from './draft-numbering';

describe('resolveDraftNumbering', () => {
  it('punto de venta electrónico: borrador sin número', () => {
    expect(resolveDraftNumbering({ number: 3, afipEnabled: true }, 41)).toEqual({
      number: null,
      fullNumber: '0003-BORRADOR',
    });
  });

  it('punto de venta manual: último + 1', () => {
    expect(resolveDraftNumbering({ number: 3, afipEnabled: false }, 41)).toEqual({
      number: 42,
      fullNumber: '0003-00000042',
    });
  });

  it('punto de venta manual sin comprobantes previos: empieza en 1', () => {
    expect(resolveDraftNumbering({ number: 3, afipEnabled: false }, null)).toEqual({
      number: 1,
      fullNumber: '0003-00000001',
    });
  });
});
