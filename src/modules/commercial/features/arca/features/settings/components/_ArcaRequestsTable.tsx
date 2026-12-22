'use client';

import { ColumnDef } from '@tanstack/react-table';
import moment from 'moment';

import { DataTable } from '@/shared/components/common/DataTable';
import { Badge } from '@/shared/components/ui/badge';

import type { ArcaRequestRow } from '../actions.server';

const columns: ColumnDef<ArcaRequestRow>[] = [
  {
    accessorKey: 'createdAt',
    header: 'Fecha',
    meta: { title: 'Fecha' },
    cell: ({ row }) => moment(row.original.createdAt).format('DD/MM/YYYY HH:mm'),
  },
  { accessorKey: 'service', header: 'Servicio', meta: { title: 'Servicio' } },
  { accessorKey: 'method', header: 'Método', meta: { title: 'Método' } },
  {
    accessorKey: 'result',
    header: 'Resultado',
    meta: { title: 'Resultado' },
    cell: ({ row }) =>
      row.original.result === 'A' ? (
        <Badge>Aprobado</Badge>
      ) : row.original.result === 'R' ? (
        <Badge variant="destructive">Rechazado</Badge>
      ) : (
        <Badge variant="outline">-</Badge>
      ),
  },
  {
    accessorKey: 'cae',
    header: 'CAE',
    meta: { title: 'CAE' },
    cell: ({ row }) => <span className="font-mono">{row.original.cae ?? '-'}</span>,
  },
  {
    accessorKey: 'observations',
    header: 'Observaciones',
    meta: { title: 'Observaciones' },
    cell: ({ row }) => (
      <span className="line-clamp-2 max-w-md break-words">{row.original.observations ?? '-'}</span>
    ),
  },
];

export function ArcaRequestsTable({ data }: { data: ArcaRequestRow[] }) {
  return (
    <DataTable
      columns={columns}
      data={data}
      totalRows={data.length}
      showSearch={false}
      tableId="commercial-arca-requests"
    />
  );
}
