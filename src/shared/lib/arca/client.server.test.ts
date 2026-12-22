import { describe, expect, it } from 'vitest';

// isTicketUsable vive en un módulo puro (ticket.ts) para poder testearlo sin 'server-only'.
import { isTicketUsable } from './ticket';

const now = new Date('2026-01-01T12:00:00Z');
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);

describe('isTicketUsable', () => {
  it('es usable si vence en más de 10 minutos', () => {
    expect(isTicketUsable(inMinutes(11), now)).toBe(true);
  });
  it('no es usable si vence en menos de 10 minutos', () => {
    expect(isTicketUsable(inMinutes(9), now)).toBe(false);
  });
  it('no es usable si ya venció', () => {
    expect(isTicketUsable(inMinutes(-5), now)).toBe(false);
  });
  it('no es usable si no hay vencimiento', () => {
    expect(isTicketUsable(null, now)).toBe(false);
  });
});
