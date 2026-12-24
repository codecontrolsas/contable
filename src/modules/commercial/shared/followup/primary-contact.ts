/**
 * Elige el contacto a mostrar de una empresa (lead o cliente): el principal activo
 * o, si no hay, el primer activo. Devuelve null si no hay contactos activos.
 */
export function pickPrimaryContact<T extends { isPrimary: boolean; isActive: boolean }>(
  contacts: T[]
): T | null {
  const active = contacts.filter((contact) => contact.isActive);
  return active.find((contact) => contact.isPrimary) ?? active[0] ?? null;
}
