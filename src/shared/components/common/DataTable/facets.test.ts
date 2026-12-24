import { describe, expect, it } from 'vitest';
import {
  createTable,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  type ColumnDef,
} from '@tanstack/table-core';

import { resolveFacets } from './facets';

type Row = { name: string };

function buildTable() {
  const columns: ColumnDef<Row>[] = [
    { accessorKey: 'name' },
    { id: 'nextStep', cell: () => null },
  ];
  return createTable<Row>({
    data: [{ name: 'a' }, { name: 'b' }, { name: 'a' }],
    columns,
    state: {},
    onStateChange: () => {},
    renderFallbackValue: null,
    getCoreRowModel: getCoreRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });
}

describe('resolveFacets', () => {
  it('no rompe con una columna sin accessor y conteos externos', () => {
    const column = buildTable().getColumn('nextStep');
    const external = new Map([['overdue', 3]]);
    expect(resolveFacets(column, external)).toBe(external);
  });

  it('devuelve undefined para una columna sin accessor y sin conteos externos', () => {
    const column = buildTable().getColumn('nextStep');
    expect(resolveFacets(column, undefined)).toBeUndefined();
  });

  it('usa los facets locales de una columna con accessor', () => {
    const column = buildTable().getColumn('name');
    expect(resolveFacets(column, undefined)?.get('a')).toBe(2);
  });

  it('prefiere los conteos externos sin calcular facets locales', () => {
    const column = buildTable().getColumn('name');
    const external = new Map([['a', 9]]);
    expect(resolveFacets(column, external)).toBe(external);
  });
});
