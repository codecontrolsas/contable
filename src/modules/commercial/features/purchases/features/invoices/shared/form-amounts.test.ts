import { describe, expect, it } from 'vitest';
import {
  formAmounts,
  perceptionAmount,
  savedInvoiceToFormAmounts,
  stalePrintedFields,
  untypedTaxesOf,
} from './form-amounts';

describe('formAmounts', () => {
  it('calcula con textos del formulario e ignora campos vacíos', () => {
    const r = formAmounts({
      lines: [
        { description: 'x', quantity: '2', unitCost: '50', vatRate: '21', lineType: 'TAXED' },
        { description: '', quantity: '', unitCost: '', vatRate: '21', lineType: 'TAXED' },
      ],
      perceptions: [{ type: 'IIBB', rate: '3', baseAmount: '100', amount: '3' }],
    });
    expect(r).toMatchObject({ subtotal: 100, vatAmount: 21, otherTaxes: 3, total: 124 });
    expect(r.lines).toHaveLength(2);
  });

  it('sin valores devuelve todo en cero', () => {
    expect(formAmounts({})).toMatchObject({ lines: [], subtotal: 0, otherTaxes: 0, total: 0 });
  });

  it('toma como cero los textos inválidos', () => {
    const r = formAmounts({
      lines: [{ description: 'x', quantity: '1', unitCost: '12abc', vatRate: '21', lineType: 'TAXED' }],
      perceptions: [{ type: 'IVA', rate: '', baseAmount: '', amount: '-5' }],
      untypedTaxes: '',
    });
    expect(r.total).toBe(0);
  });

  it('separa los netos por tipo y no cobra IVA fuera de lo gravado', () => {
    const line = { description: 'x', quantity: '1', unitCost: '100', vatRate: '21' };
    const r = formAmounts({
      lines: [
        { ...line, lineType: 'TAXED' },
        { ...line, lineType: 'NON_TAXED' },
        { ...line, lineType: 'EXEMPT' },
      ],
    });
    expect(r).toMatchObject({ netTaxed: 100, netNonTaxed: 100, netExempt: 100, vatAmount: 21, total: 321 });
  });

  it('usa el importe y el total impresos, y suma los tributos sin detalle', () => {
    const r = formAmounts({
      lines: [
        { description: 'x', quantity: '3', unitCost: '33.33', vatRate: '21', lineType: 'TAXED', printedSubtotal: '100' },
      ],
      untypedTaxes: '10',
      printedTotal: '131.05',
    });
    expect(r).toMatchObject({ subtotal: 100.05, vatAmount: 21, otherTaxes: 10, total: 131.05 });
  });
});

describe('perceptionAmount', () => {
  it('calcula el importe con dos decimales', () => {
    expect(perceptionAmount('3', '1000')).toBe('30.00');
    expect(perceptionAmount('1.005', '100')).toBe('1.01');
  });

  it('no calcula si falta la base o la alícuota, para no pisar un importe cargado a mano', () => {
    expect(perceptionAmount('', '1000')).toBeNull();
    expect(perceptionAmount('3', '')).toBeNull();
    expect(perceptionAmount('0', '1000')).toBeNull();
  });
});

describe('stalePrintedFields', () => {
  it.each(['quantity', 'unitCost'])('cambiar %s borra el neto y el IVA impresos de esa línea', (field) => {
    const line = ['lines.1.printedSubtotal', 'lines.1.printedVatAmount'];
    expect(stalePrintedFields(`lines.1.${field}`, 'create')).toEqual(line);
    expect(stalePrintedFields(`lines.1.${field}`, 'edit')).toEqual([...line, 'printedTotal']);
  });

  it.each(['vatRate', 'lineType'])('cambiar %s borra solo el IVA impreso de esa línea', (field) => {
    expect(stalePrintedFields(`lines.1.${field}`, 'create')).toEqual(['lines.1.printedVatAmount']);
    expect(stalePrintedFields(`lines.1.${field}`, 'edit')).toEqual(['lines.1.printedVatAmount', 'printedTotal']);
  });

  it.each([
    'lines',
    'perceptions',
    'perceptions.0.rate',
    'perceptions.0.baseAmount',
    'perceptions.0.amount',
    'untypedTaxes',
  ])('en edición, cambiar %s borra el total impreso; en el alta se conserva', (field) => {
    expect(stalePrintedFields(field, 'edit')).toEqual(['printedTotal']);
    expect(stalePrintedFields(field, 'create')).toEqual([]);
  });

  // Elegir un producto no cambia importes: si trae otro costo o alícuota, esos cambios llegan aparte.
  it.each(['notes', 'number', 'lines.0.productId', 'lines.0.description', 'lines.0.printedSubtotal', 'lines.0.printedVatAmount', 'perceptions.0.jurisdiction', 'printedTotal'])(
    'cambiar %s no toca los importes impresos',
    (field) => {
      expect(stalePrintedFields(field, 'edit')).toEqual([]);
    }
  );
});

describe('savedInvoiceToFormAmounts', () => {
  const line = {
    productId: null,
    description: 'Servicio',
    quantity: 1,
    unitCost: 1000,
    vatRate: 21,
    lineType: 'TAXED' as const,
    subtotal: 1000,
    vatAmount: 210,
    total: 1210,
  };
  const iibb = { type: 'IIBB' as const, jurisdiction: 'Mendoza', rate: 3, baseAmount: 1000, amount: 30 };

  it('editar sin tocar nada conserva los importes guardados', () => {
    const values = savedInvoiceToFormAmounts({ lines: [line], perceptions: [iibb], otherTaxes: 30, total: 1240 });
    expect(values).toEqual({
      lines: [
        {
          productId: undefined,
          description: 'Servicio',
          quantity: '1',
          unitCost: '1000',
          vatRate: '21',
          lineType: 'TAXED',
          printedSubtotal: '1000.00',
          printedVatAmount: '210.00',
        },
      ],
      perceptions: [{ type: 'IIBB', jurisdiction: 'Mendoza', rate: '3', baseAmount: '1000', amount: '30' }],
      printedTotal: '1240.00',
      untypedTaxes: undefined,
    });
    expect(formAmounts(values)).toMatchObject({ subtotal: 1000, vatAmount: 210, otherTaxes: 30, total: 1240 });
  });

  it.each([
    { name: 'IVA informado por AFIP', unitCost: 1000.02, quantity: 1, subtotal: 1000.02, vatAmount: 210.01, total: 1210.03 },
    { name: 'neto ajustado al total impreso', unitCost: 333.33, quantity: 3, subtotal: 1000.5, vatAmount: 210, total: 1210.5 },
  ])('conserva neto e IVA cuando el IVA no es neto × alícuota: $name', ({ unitCost, quantity, subtotal, vatAmount, total }) => {
    const values = savedInvoiceToFormAmounts({
      lines: [{ ...line, unitCost, quantity, subtotal, vatAmount, total }],
      perceptions: [],
      otherTaxes: 0,
      total,
    });
    expect(formAmounts(values)).toMatchObject({ subtotal, netTaxed: subtotal, vatAmount, otherTaxes: 0, total });
  });

  it('cambiar la alícuota descarta el IVA guardado', () => {
    const values = savedInvoiceToFormAmounts({
      lines: [{ ...line, subtotal: 10, unitCost: 10, vatAmount: 2.11, total: 12.11 }],
      perceptions: [],
      otherTaxes: 0,
      total: 12.11,
    });
    expect(formAmounts(values).vatAmount).toBe(2.11);
    const stale = stalePrintedFields('lines.0.vatRate', 'edit');
    expect(stale).toContain('lines.0.printedVatAmount');
    const edited = formAmounts({
      lines: [{ ...values.lines[0], vatRate: '27', printedVatAmount: undefined }],
      perceptions: [],
    });
    expect(edited).toMatchObject({ subtotal: 10, vatAmount: 2.7, total: 12.7 });
  });

  it('no suma dos veces los tributos de una línea genérica de AFIP igual al total', () => {
    const values = savedInvoiceToFormAmounts({
      lines: [{ ...line, unitCost: 1240, vatRate: 0, subtotal: 1240, vatAmount: 0, total: 1240 }],
      perceptions: [],
      otherTaxes: 30,
      total: 1240,
    });
    expect(values.untypedTaxes).toBeUndefined();
    expect(formAmounts(values)).toMatchObject({ subtotal: 1240, vatAmount: 0, otherTaxes: 0, total: 1240 });
  });

  it('conserva los tributos importados sin percepción detallada', () => {
    const values = savedInvoiceToFormAmounts({ lines: [line], perceptions: [iibb], otherTaxes: 50.1, total: 1260.1 });
    expect(values.untypedTaxes).toBe('20.10');
    expect(formAmounts(values)).toMatchObject({ otherTaxes: 50.1, total: 1260.1 });
  });
});

describe('untypedTaxesOf', () => {
  it('es el resto sin arrastrar errores de coma flotante y nunca es negativo', () => {
    expect(untypedTaxesOf(0.3, [{ amount: 0.1 }, { amount: 0.2 }])).toBe(0);
    expect(untypedTaxesOf(10, [{ amount: 30 }])).toBe(0);
    expect(untypedTaxesOf(50.1, [{ amount: 30 }])).toBe(20.1);
  });
});
