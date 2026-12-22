import { describe, expect, it } from 'vitest';

import { canCancelInvoice, getArcaStatus, willAuthorizeWithArca } from './arca-status';

describe('getArcaStatus', () => {
  it('con CAE está autorizada, sea cual sea el punto de venta o el estado', () => {
    expect(getArcaStatus({ status: 'CONFIRMED', cae: '123', afipEnabled: true })).toBe('AUTHORIZED');
    expect(getArcaStatus({ status: 'DRAFT', cae: '123', afipEnabled: false })).toBe('AUTHORIZED');
    expect(getArcaStatus({ status: 'CANCELLED', cae: '123', afipEnabled: true })).toBe('AUTHORIZED');
  });

  it('CAE obtenido en homologación → HOMOLOGATION (sin validez fiscal)', () => {
    expect(getArcaStatus({ status: 'CONFIRMED', cae: '123', afipEnabled: true, arcaEnvironment: 'HOMOLOGACION' })).toBe('HOMOLOGATION');
    expect(getArcaStatus({ status: 'CONFIRMED', cae: '123', afipEnabled: true, arcaEnvironment: 'PRODUCCION' })).toBe('AUTHORIZED');
    expect(getArcaStatus({ status: 'CONFIRMED', cae: '123', afipEnabled: true, arcaEnvironment: null })).toBe('AUTHORIZED');
  });

  it('sin CAE en punto electrónico es borrador solo si sigue en borrador', () => {
    expect(getArcaStatus({ status: 'DRAFT', cae: null, afipEnabled: true })).toBe('DRAFT');
    expect(getArcaStatus({ status: 'CONFIRMED', cae: null, afipEnabled: true })).toBeNull();
  });

  it('en punto manual sin CAE no hay estado', () => {
    expect(getArcaStatus({ status: 'DRAFT', cae: null, afipEnabled: false })).toBeNull();
  });
});

describe('willAuthorizeWithArca', () => {
  it('solo si es electrónico y no tiene CAE', () => {
    expect(willAuthorizeWithArca({ cae: null, afipEnabled: true })).toBe(true);
    expect(willAuthorizeWithArca({ cae: '123', afipEnabled: true })).toBe(false);
    expect(willAuthorizeWithArca({ cae: null, afipEnabled: false })).toBe(false);
  });
});

describe('canCancelInvoice', () => {
  it('oculta Anular si no es borrador y tiene CAE', () => {
    expect(canCancelInvoice({ status: 'CONFIRMED', cae: '123' })).toBe(false);
    expect(canCancelInvoice({ status: 'PAID', cae: '123' })).toBe(false);
  });
  it('un borrador con CAE cargado a mano conserva sus acciones', () => {
    expect(canCancelInvoice({ status: 'DRAFT', cae: '123' })).toBe(true);
  });
  it('sin CAE se puede anular salvo que ya esté anulada', () => {
    expect(canCancelInvoice({ status: 'CONFIRMED', cae: null })).toBe(true);
    expect(canCancelInvoice({ status: 'CANCELLED', cae: null })).toBe(false);
  });
});
