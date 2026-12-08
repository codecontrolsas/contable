import { describe, expect, it, vi } from 'vitest';
import { openInNewTab, type TabOpener } from './open-in-new-tab';
import type { ActionResult } from './action-result';

function fakeOpener() {
  const tab = { location: { href: '' }, opener: {} as unknown, close: vi.fn() };
  const opener: TabOpener = { open: vi.fn(() => tab) };
  return { opener, tab };
}

describe('openInNewTab', () => {
  it('abre la pestaña antes de esperar la URL (Safari bloquea ventanas abiertas después de un await)', async () => {
    const { opener } = fakeOpener();
    let resolveUrl: (value: ActionResult<string>) => void = () => {};
    const pending = openInNewTab(() => new Promise((resolve) => (resolveUrl = resolve)), opener);

    expect(opener.open).toHaveBeenCalledTimes(1);

    resolveUrl({ ok: true, data: '/api/storage/a.pdf' });
    await pending;
  });

  it('carga la URL en la pestaña abierta', async () => {
    const { opener, tab } = fakeOpener();
    const error = await openInNewTab(async () => ({ ok: true, data: '/api/storage/a.pdf' }), opener);
    expect(error).toBeNull();
    expect(tab.location.href).toBe('/api/storage/a.pdf');
    expect(tab.opener).toBeNull();
  });

  it('cierra la pestaña y devuelve el error si no hay URL', async () => {
    const { opener, tab } = fakeOpener();
    const error = await openInNewTab(async () => ({ ok: false, error: 'Adjunto no encontrado' }), opener);
    expect(error).toBe('Adjunto no encontrado');
    expect(tab.close).toHaveBeenCalled();
  });

  it('si el navegador bloqueó la pestaña en blanco, intenta abrir la URL directamente', async () => {
    const opener: TabOpener = { open: vi.fn(() => null) };
    const error = await openInNewTab(async () => ({ ok: true, data: '/api/storage/a.pdf' }), opener);
    expect(error).toBeNull();
    expect(opener.open).toHaveBeenLastCalledWith('/api/storage/a.pdf', '_blank', 'noopener,noreferrer');
  });
});
