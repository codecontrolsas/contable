import type { ActionResult } from './action-result';

interface OpenedTab {
  location: { href: string };
  opener: unknown;
  close: () => void;
}

/** Lo mínimo de `window` que se usa (inyectable para tests) */
export interface TabOpener {
  open: (url?: string, target?: string, features?: string) => OpenedTab | null;
}

/**
 * Abre en una pestaña nueva una URL que se obtiene de forma asíncrona.
 * La pestaña se abre ANTES de esperar la URL: Safari/iOS bloquea las ventanas
 * abiertas fuera del gesto del usuario (después de un await).
 * Devuelve el mensaje de error o null si se abrió.
 */
export async function openInNewTab(
  getUrl: () => Promise<ActionResult<string>>,
  opener: TabOpener = window as unknown as TabOpener,
): Promise<string | null> {
  const tab = opener.open('', '_blank');
  const result = await getUrl();

  if (!result.ok) {
    tab?.close();
    return result.error;
  }

  if (tab) {
    tab.opener = null;
    tab.location.href = result.data;
  } else {
    opener.open(result.data, '_blank', 'noopener,noreferrer');
  }
  return null;
}
