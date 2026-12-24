/** Prefijo de todo lo que se cachea de secuencias: invalidarlo refresca botón y avisos. */
export const SEQUENCES_QUERY_KEY = ['crm-sequences'] as const;
export const STARTABLE_SEQUENCES_QUERY_KEY = [...SEQUENCES_QUERY_KEY, 'startable'] as const;
export const activeRunsQueryKey = (kind: 'lead' | 'client', id: string, opportunityId: string | null) =>
  [...SEQUENCES_QUERY_KEY, 'runs', kind, id, opportunityId] as const;
