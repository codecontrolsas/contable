'use client';

import moment from 'moment';

import { Badge } from '@/shared/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';

import type { ArcaRequestRow } from '../actions.server';

function ResultBadge({ result }: { result: string | null }) {
  if (result === 'A') return <Badge>Aprobado</Badge>;
  if (result === 'R') return <Badge variant="destructive">Rechazado</Badge>;
  return <Badge variant="outline">-</Badge>;
}

/**
 * Últimos 50 pedidos a ARCA. Son pocos y vienen todos juntos del servidor: se muestran en una
 * tabla simple, sin la paginación ni el orden del DataTable (que trabajan contra la URL).
 */
export function ArcaRequestsTable({ data }: { data: ArcaRequestRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border" data-testid="arca-requests-table">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Fecha</TableHead>
            <TableHead>Servicio</TableHead>
            <TableHead>Método</TableHead>
            <TableHead>Resultado</TableHead>
            <TableHead>CAE</TableHead>
            <TableHead>Observaciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="h-16 text-center text-muted-foreground">
                Todavía no hay pedidos a ARCA.
              </TableCell>
            </TableRow>
          ) : (
            data.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap">{moment(row.createdAt).format('DD/MM/YYYY HH:mm')}</TableCell>
                <TableCell>{row.service}</TableCell>
                <TableCell>{row.method}</TableCell>
                <TableCell>
                  <ResultBadge result={row.result} />
                </TableCell>
                <TableCell className="font-mono">{row.cae ?? '-'}</TableCell>
                <TableCell>
                  <span className="line-clamp-2 max-w-md break-words whitespace-normal">{row.observations ?? '-'}</span>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
