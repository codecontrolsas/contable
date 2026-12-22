import { describe, expect, it } from 'vitest';
import {
  headerMarks,
  lineKey,
  lineMarks,
  marksAfterConversion,
  pendingReviewLabels,
  reviewKeyOf,
} from './reading-review';

describe('marcas para revisar', () => {
  it('el número marca punto de venta y número; la moneda no tiene campo', () => {
    expect(headerMarks(['number', 'currency', 'total'])).toEqual([
      'pointOfSale',
      'number',
      'printedTotal',
    ]);
  });

  it('la marca sigue a la línea cuando se quita otra', () => {
    const marks = new Set(lineMarks([2], ['a', 'b', 'c']));
    expect(pendingReviewLabels(marks, ['a', 'b', 'c'], false)).toEqual(['línea 3']);
    expect(pendingReviewLabels(marks, ['b', 'c'], false)).toEqual(['línea 2']);
    expect(pendingReviewLabels(marks, ['a', 'b'], false)).toEqual([]);
  });

  it('ignora posiciones sin fila', () => {
    expect(lineMarks([0, 5], ['a'])).toEqual([lineKey('a')]);
  });

  it('nombra lo pendiente en el orden de la pantalla y sin repetir', () => {
    const marks = new Set([
      ...headerMarks(['total', 'perceptions', 'dueDate', 'number']),
      ...lineMarks([0], ['a']),
    ]);
    expect(pendingReviewLabels(marks, ['a'], false)).toEqual([
      'número',
      'vencimiento',
      'línea 1',
      'percepciones',
      'total impreso',
    ]);
  });

  it('no nombra lo que está en una sección oculta', () => {
    const marks = new Set(headerMarks(['dueDate', 'perceptions', 'total']));
    // Falta el tipo de cambio: no se ven líneas, percepciones ni totales.
    expect(pendingReviewLabels(marks, [], true)).toEqual(['vencimiento']);
    // Sin líneas no se ven los totales.
    expect(pendingReviewLabels(marks, [], false)).toEqual(['vencimiento', 'percepciones']);
    expect(pendingReviewLabels(marks, ['a'], false)).toEqual([
      'vencimiento',
      'percepciones',
      'total impreso',
    ]);
  });

  it('reconoce el campo que se tocó', () => {
    expect(reviewKeyOf('cae', [])).toBe('cae');
    expect(reviewKeyOf('lines.1.quantity', ['a', 'b'])).toBe(lineKey('b'));
    expect(reviewKeyOf('perceptions.0.amount', [])).toBe('perceptions');
    expect(reviewKeyOf('lines.4.quantity', ['a'])).toBeNull();
    expect(reviewKeyOf('lines', ['a'])).toBeNull();
    expect(reviewKeyOf('notes', [])).toBeNull();
  });

  it('al convertir no vuelve a marcar lo que ya se tocó y suma lo nuevo', () => {
    // 'supplierId' ya se tocó; 'cae' sigue pendiente; las líneas viejas se reemplazan.
    const current = headerMarks(['cae']).concat(lineKey('vieja'));
    expect(
      marksAfterConversion(current, ['supplier', 'cae'], ['supplier', 'cae', 'perceptions'])
    ).toEqual(['cae', 'perceptions']);
  });
});
