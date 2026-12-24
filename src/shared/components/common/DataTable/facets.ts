import type { Column } from '@tanstack/react-table';

/**
 * Resuelve los conteos de un filtro faceteado.
 * - Con conteos externos (server-side) no calcula facets locales.
 * - Una columna sin accessor (display column) no tiene facets: TanStack
 *   falla al calcularlos, así que se devuelve undefined.
 */
export function resolveFacets<TData, TValue>(
  column: Column<TData, TValue> | undefined,
  externalCounts?: Map<string, number>
): Map<string, number> | undefined {
  if (externalCounts) return externalCounts;
  if (!column?.accessorFn) return undefined;
  return column.getFacetedUniqueValues();
}
