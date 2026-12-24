export const OPPORTUNITY_BOARD_QUERY_KEY = ['opportunity-board'] as const;
/** Prefijo de todos los detalles de oportunidad abiertos en el panel lateral. */
export const OPPORTUNITY_DETAIL_QUERY_KEY = ['opportunity-detail'] as const;
export const opportunityDetailQueryKey = (id: string) => [...OPPORTUNITY_DETAIL_QUERY_KEY, id] as const;
