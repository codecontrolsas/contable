import { describe, expect, it } from 'vitest';

import type { ReviewField } from '@/shared/lib/document-ai/invoice-schema';

import { lineKey, makeReviewMarks } from './review-marks';

type TestKey = 'customerId' | 'pointOfSaleId' | 'number' | 'printedTotal';

const table: Record<ReviewField, { keys: TestKey[]; label: string }> = {
  supplier: { keys: ['customerId'], label: 'cliente' },
  customer: { keys: [], label: 'cliente (receptor)' },
  voucherType: { keys: [], label: 'tipo de comprobante' },
  number: { keys: ['pointOfSaleId', 'number'], label: 'número' },
  issueDate: { keys: [], label: 'fecha de emisión' },
  dueDate: { keys: [], label: 'vencimiento' },
  cae: { keys: [], label: 'CAE' },
  currency: { keys: [], label: 'moneda' },
  perceptions: { keys: [], label: 'percepciones' },
  total: { keys: ['printedTotal'], label: 'total impreso' },
};

const marks = makeReviewMarks(table);

describe('makeReviewMarks', () => {
  it('devuelve las claves de cabecera de la tabla dada', () => {
    expect(marks.headerMarks(['number', 'currency', 'total'])).toEqual(['pointOfSaleId', 'number', 'printedTotal']);
  });

  it('nombra lo pendiente con las etiquetas de la tabla, y las líneas por su posición actual', () => {
    const set = new Set([...marks.headerMarks(['supplier', 'total']), ...marks.lineMarks([1], ['a', 'b'])]);
    expect(marks.pendingReviewLabels(set, ['a', 'b'], false)).toEqual(['cliente', 'línea 2', 'total impreso']);
    expect(marks.pendingReviewLabels(set, [], false)).toEqual(['cliente']);
  });

  it('reconoce el campo tocado según la tabla', () => {
    expect(marks.reviewKeyOf('pointOfSaleId', [])).toBe('pointOfSaleId');
    expect(marks.reviewKeyOf('lines.0.quantity', ['a'])).toBe(lineKey('a'));
    expect(marks.reviewKeyOf('cae', [])).toBeNull();
  });

  it('al convertir descarta las líneas y suma lo que recién aparece', () => {
    const current = [...marks.headerMarks(['supplier']), lineKey('vieja')];
    expect(marks.marksAfterConversion(current, ['supplier'], ['supplier', 'total'])).toEqual([
      'customerId',
      'printedTotal',
    ]);
  });
});
