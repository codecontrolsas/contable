import { describe, expect, it } from 'vitest';
import { todayKey } from './dates';
import {
  acceptedQuote,
  compareBoardCards,
  isForToday,
  lastMovementAt,
  pickDisplayAmount,
  stalledReason,
} from './opportunity-rules';

const TODAY = '2026-12-24';
const base = { stage: 'CONTACT' as const, nextStepDueKey: '2026-12-30' as string | null, today: TODAY };

describe('lastMovementAt', () => {
  it('devuelve el máximo entre cambio de etapa y última actividad', () => {
    const a = new Date('2026-12-01T10:00:00Z');
    const b = new Date('2026-12-05T10:00:00Z');
    expect(lastMovementAt(a, b)).toEqual(b);
    expect(lastMovementAt(b, a)).toEqual(b);
    expect(lastMovementAt(a, null)).toEqual(a);
  });
});

describe('stalledReason', () => {
  it('usa el día argentino: 01:00 UTC del 24 sigue siendo el 23', () => {
    const today = todayKey(new Date('2026-12-24T01:00:00Z'));
    expect(
      stalledReason({
        stage: 'CONTACT',
        nextStepDueKey: '2026-12-23',
        lastMovementAt: new Date('2026-12-24T00:30:00Z'),
        today,
      })
    ).toBeNull();
    expect(isForToday('CONTACT', '2026-12-23', today)).toBe(true);
  });

  it('vencido gana sobre sin movimiento', () => {
    const r = stalledReason({ ...base, nextStepDueKey: '2026-12-20', lastMovementAt: new Date('2026-11-01T12:00:00Z') });
    expect(r).toEqual({ kind: 'overdue', label: 'Próximo paso vencido' });
  });

  it('sin próximo paso', () => {
    const r = stalledReason({ ...base, nextStepDueKey: null, lastMovementAt: new Date('2026-12-23T12:00:00Z') });
    expect(r?.label).toBe('Sin próximo paso');
    expect(r?.kind).toBe('no_next_step');
  });

  it('15 días sin movimiento con próximo paso futuro', () => {
    const r = stalledReason({ ...base, lastMovementAt: new Date('2026-12-09T12:00:00Z') });
    expect(r).toEqual({ kind: 'no_movement', label: 'Sin movimiento hace 15 días', days: 15 });
  });

  it('cuenta los días en Argentina: 02:00Z del 10 es el 9 a las 23:00 → 15 días', () => {
    const r = stalledReason({ ...base, lastMovementAt: new Date('2026-12-10T02:00:00Z') });
    expect(r).toEqual({ kind: 'no_movement', label: 'Sin movimiento hace 15 días', days: 15 });
  });

  it('02:00Z del 11 es el 10 a las 23:00 → 14 días, no está trabada', () => {
    expect(stalledReason({ ...base, lastMovementAt: new Date('2026-12-11T02:00:00Z') })).toBeNull();
  });

  it('14 días no es trabada', () => {
    expect(stalledReason({ ...base, lastMovementAt: new Date('2026-12-10T12:00:00Z') })).toBeNull();
  });

  it('WON y LOST nunca están trabadas', () => {
    const old = new Date('2026-01-01T12:00:00Z');
    expect(stalledReason({ ...base, stage: 'WON', nextStepDueKey: null, lastMovementAt: old })).toBeNull();
    expect(stalledReason({ ...base, stage: 'LOST', nextStepDueKey: null, lastMovementAt: old })).toBeNull();
  });
});

describe('isForToday', () => {
  it('cubre hoy y vencidas solo en etapas abiertas', () => {
    expect(isForToday('NEGOTIATION', TODAY, TODAY)).toBe(true);
    expect(isForToday('QUOTE_SENT', '2026-12-25', TODAY)).toBe(false);
    expect(isForToday('CONTACT', null, TODAY)).toBe(false);
    expect(isForToday('WON', '2026-12-01', TODAY)).toBe(false);
    expect(isForToday('LOST', '2026-12-01', TODAY)).toBe(false);
  });
});

describe('pickDisplayAmount', () => {
  const manual = { amount: 500, currency: 'ARS' as const };
  it('el más reciente entre SENT/ACCEPTED/COMPLETED', () => {
    const r = pickDisplayAmount(
      [
        { status: 'SENT', issueDate: new Date('2026-11-01'), total: 100, currency: 'ARS' },
        { status: 'ACCEPTED', issueDate: new Date('2026-12-01'), total: 200, currency: 'USD' },
        { status: 'DRAFT', issueDate: new Date('2026-12-10'), total: 999, currency: 'ARS' },
      ],
      manual
    );
    expect(r).toEqual({ amount: 200, currency: 'USD' });
  });
  it('solo DRAFT/REJECTED → manual', () => {
    const r = pickDisplayAmount(
      [
        { status: 'DRAFT', issueDate: new Date('2026-12-10'), total: 1, currency: 'ARS' },
        { status: 'REJECTED', issueDate: new Date('2026-12-11'), total: 2, currency: 'ARS' },
      ],
      manual
    );
    expect(r).toEqual({ amount: 500, currency: 'ARS' });
  });
  it('nada → null', () => {
    expect(pickDisplayAmount([], { amount: null, currency: 'ARS' })).toBeNull();
  });
});

describe('acceptedQuote', () => {
  it('primero ACCEPTED o COMPLETED', () => {
    expect(
      acceptedQuote([
        { number: 'A-1', status: 'SENT' },
        { number: 'A-2', status: 'COMPLETED' },
        { number: 'A-3', status: 'ACCEPTED' },
      ])
    ).toEqual({ number: 'A-2' });
    expect(acceptedQuote([{ number: 'A-1', status: 'SENT' }])).toBeNull();
  });
});

describe('compareBoardCards', () => {
  const card = (name: string, o: Partial<{ isOverdue: boolean; isToday: boolean; stalled: boolean; nextStepDueKey: string | null }> = {}) => ({
    isOverdue: false,
    isToday: false,
    stalled: false,
    nextStepDueKey: null as string | null,
    name,
    ...o,
  });
  it('vencidas, hoy, trabadas, resto', () => {
    const resto = card('resto');
    const trabada = card('trabada', { stalled: true });
    const hoy = card('hoy', { isToday: true });
    const vencida = card('vencida', { isOverdue: true });
    expect([resto, trabada, hoy, vencida].sort(compareBoardCards).map((c) => c.name)).toEqual([
      'vencida',
      'hoy',
      'trabada',
      'resto',
    ]);
  });
  it('resto por fecha (null al final) y luego nombre', () => {
    const l = [
      card('b', { nextStepDueKey: null }),
      card('z', { nextStepDueKey: '2026-12-26' }),
      card('a', { nextStepDueKey: '2026-12-26' }),
      card('c', { nextStepDueKey: '2026-12-25' }),
    ];
    expect(l.sort(compareBoardCards).map((c) => c.name)).toEqual(['c', 'a', 'z', 'b']);
  });
});
