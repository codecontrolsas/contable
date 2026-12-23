import { describe, expect, it } from 'vitest';
import { STATEMENT_ROW_KINDS } from '@/shared/lib/document-ai/statement-schema';
import {
  allowedDestinations,
  allowedDestinationsFor,
  allowedMovementTypes,
  documentDestinationAllowed,
  suggestDestination,
  suggestMovementType,
} from './destination';
import type { MergedStatementRow } from './types';

const row = (o: Partial<MergedStatementRow>): MergedStatementRow => ({
  key: 'p1-l0',
  page: 1,
  line: 0,
  date: '2026-01-01',
  description: 'x',
  reference: null,
  amount: -100,
  balance: null,
  counterpartyTaxId: null,
  checkNumber: null,
  kind: 'OTHER',
  problems: [],
  ...o,
});

describe('suggestDestination', () => {
  it.each(['FEE', 'TAX', 'INTEREST'] as const)('%s va a cuenta', (kind) => {
    expect(suggestDestination(row({ kind }))).toBe('ACCOUNT');
  });
  it('egreso con CUIT: orden de pago', () => {
    for (const kind of ['TRANSFER_OUT', 'WITHDRAWAL', 'DEBIT'] as const) {
      expect(suggestDestination(row({ kind, counterpartyTaxId: '20111111112' }))).toBe('PAYMENT_ORDER');
    }
  });
  it('ingreso con CUIT: recibo', () => {
    for (const kind of ['TRANSFER_IN', 'DEPOSIT'] as const) {
      expect(suggestDestination(row({ kind, amount: 100, counterpartyTaxId: '20111111112' }))).toBe('RECEIPT');
    }
  });
  it('sin CUIT o resto de tipos: ninguno', () => {
    expect(suggestDestination(row({ kind: 'TRANSFER_OUT' }))).toBe('NONE');
    expect(suggestDestination(row({ kind: 'OTHER', counterpartyTaxId: '20111111112' }))).toBe('NONE');
    expect(suggestDestination(row({ kind: 'CHECK_DEPOSIT', amount: 5, counterpartyTaxId: '1' }))).toBe('NONE');
  });
  it('no sugiere un destino que el signo no permite', () => {
    expect(suggestDestination(row({ kind: 'TRANSFER_OUT', amount: 100, counterpartyTaxId: '1' }))).toBe('NONE');
  });
});

describe('suggestMovementType', () => {
  it('mapeo por tipo', () => {
    expect(suggestMovementType(row({ kind: 'TRANSFER_IN', amount: 1 }))).toBe('TRANSFER_IN');
    expect(suggestMovementType(row({ kind: 'CHECK_DEPOSIT', amount: 1 }))).toBe('DEPOSIT');
    expect(suggestMovementType(row({ kind: 'TAX' }))).toBe('DEBIT');
    expect(suggestMovementType(row({ kind: 'CHECK_DEBIT' }))).toBe('DEBIT');
    expect(suggestMovementType(row({ kind: 'FEE' }))).toBe('FEE');
    expect(suggestMovementType(row({ kind: 'INTEREST', amount: 1 }))).toBe('INTEREST');
    expect(suggestMovementType(row({ kind: 'OTHER', amount: 1 }))).toBe('DEPOSIT');
    expect(suggestMovementType(row({ kind: 'OTHER', amount: -1 }))).toBe('WITHDRAWAL');
  });
  it('el tipo sugerido siempre es compatible con el signo', () => {
    for (const kind of STATEMENT_ROW_KINDS) {
      for (const amount of [250.5, -250.5]) {
        expect(allowedMovementTypes(amount)).toContain(suggestMovementType(row({ kind, amount })));
      }
    }
  });
});

describe('permitidos', () => {
  it('tipos por signo', () => {
    expect(allowedMovementTypes(1)).toEqual(['DEPOSIT', 'TRANSFER_IN', 'INTEREST']);
    expect(allowedMovementTypes(-1)).toEqual(['WITHDRAWAL', 'TRANSFER_OUT', 'DEBIT', 'FEE']);
  });
  it('destinos por signo', () => {
    expect(allowedDestinations(-1)).toContain('PAYMENT_ORDER');
    expect(allowedDestinations(-1)).not.toContain('RECEIPT');
    expect(allowedDestinations(1)).toContain('RECEIPT');
    expect(allowedDestinations(1)).not.toContain('PAYMENT_ORDER');
  });
});

describe('destinos según el tipo de movimiento', () => {
  it('una comisión no genera orden de pago', () => {
    expect(allowedDestinationsFor(-100, 'FEE')).toEqual(['ACCOUNT', 'NONE']);
    expect(documentDestinationAllowed('PAYMENT_ORDER', 'FEE')).toBe(false);
  });

  it('extracción, transferencia enviada y débito sí', () => {
    for (const type of ['WITHDRAWAL', 'TRANSFER_OUT', 'DEBIT'] as const) {
      expect(allowedDestinationsFor(-100, type)).toEqual(['ACCOUNT', 'PAYMENT_ORDER', 'NONE']);
    }
  });

  it('un interés no genera recibo; depósito y transferencia recibida sí', () => {
    expect(allowedDestinationsFor(100, 'INTEREST')).toEqual(['ACCOUNT', 'NONE']);
    expect(allowedDestinationsFor(100, 'DEPOSIT')).toEqual(['ACCOUNT', 'RECEIPT', 'NONE']);
    expect(allowedDestinationsFor(100, 'TRANSFER_IN')).toEqual(['ACCOUNT', 'RECEIPT', 'NONE']);
  });

  it('cuenta y sin asiento valen para cualquier tipo', () => {
    expect(documentDestinationAllowed('ACCOUNT', 'FEE')).toBe(true);
    expect(documentDestinationAllowed('NONE', 'INTEREST')).toBe(true);
  });
});
