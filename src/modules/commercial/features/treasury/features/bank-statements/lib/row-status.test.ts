import { describe, expect, it } from 'vitest';

import type { AmbiguousOption, ReviewRow } from '../review.server';
import { statementRowStatus } from './row-status';

const row = (match: ReviewRow['match'], checkNumber: string | null = null): ReviewRow => ({
  key: 'p1-l0',
  page: 1,
  line: 0,
  date: '2026-11-05',
  description: 'MOVIMIENTO',
  reference: null,
  amount: -100,
  balance: null,
  counterpartyTaxId: null,
  checkNumber,
  kind: 'OTHER',
  problems: [],
  match,
  destination: 'NONE',
  movementType: 'WITHDRAWAL',
  suggestedAccountId: null,
  suggestedPartyId: null,
});

const option = (movementId: string): AmbiguousOption => ({ movementId, label: movementId, date: '2026-11-05', amount: -100 });
const ambiguous = row({ kind: 'AMBIGUOUS', movementIds: ['m1', 'm2', 'm3'] });

describe('statementRowStatus', () => {
  it('ambiguo: cuenta las opciones libres que se muestran, no los candidatos', () => {
    expect(statementRowStatus(ambiguous, [option('m1'), option('m2')])).toBe('2 posibles: elegir');
  });

  it('ambiguo con una sola opción libre', () => {
    expect(statementRowStatus(ambiguous, [option('m1')])).toBe('1 posible: elegir');
  });

  it('ambiguo sin opciones libres: ya cargado en otro resumen', () => {
    expect(statementRowStatus(ambiguous, [])).toBe('Ya cargado en otro resumen');
  });

  it('el resto de los estados', () => {
    expect(statementRowStatus(row({ kind: 'ALREADY_RECORDED', movementId: 'm', label: 'OP-1' }), [])).toBe(
      'Ya registrado: OP-1'
    );
    expect(statementRowStatus(row({ kind: 'ALREADY_IN_STATEMENT', movementId: 'm', label: 'x' }), [])).toBe(
      'Ya cargado en otro resumen'
    );
    expect(statementRowStatus(row({ kind: 'OWN_CHECK', checkId: 'c' }, '123'), [])).toBe('Cheque propio N° 123');
    expect(statementRowStatus(row({ kind: 'NEW' }), [])).toBe('Nuevo');
  });
});
