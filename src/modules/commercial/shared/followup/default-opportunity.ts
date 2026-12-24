export type OpportunityOption = { id: string; name: string };

/**
 * Valor inicial del campo "Oportunidad" de los diálogos de seguimiento (cadena vacía = sin oportunidad):
 * la indicada si está entre las opciones; si no, la única disponible; si no, ninguna.
 */
export function pickDefaultOpportunity(
  opportunities: OpportunityOption[],
  defaultId?: string | null
): string {
  if (defaultId && opportunities.some((o) => o.id === defaultId)) return defaultId;
  if (opportunities.length === 1) return opportunities[0].id;
  return '';
}
