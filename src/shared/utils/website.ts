/**
 * Normaliza un sitio web cargado a mano: "empresa.com" → "https://empresa.com".
 * Devuelve null si está vacío y undefined si no es una dirección web válida (solo http/https).
 */
export function normalizeWebsite(value: string | null | undefined): string | null | undefined {
  const raw = value?.trim();
  if (!raw) return null;
  if (/\s/.test(raw)) return undefined;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
    return isWeb && !url.username && url.hostname.includes('.') ? candidate : undefined;
  } catch {
    return undefined;
  }
}

/** Texto corto para mostrar el enlace: sin protocolo ni barra final. */
export function websiteLabel(website: string): string {
  return website.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}
