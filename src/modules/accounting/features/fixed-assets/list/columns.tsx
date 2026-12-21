'use client';

import type { ColumnDef } from '@tanstack/react-table';

import { Eye, MoreHorizontal, Pencil, RotateCcw, XCircle } from 'lucide-react';
import moment from 'moment';
import Link from 'next/link';

import { DataTableColumnHeader } from '@/shared/components/common/DataTable';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import type { ModulePermissions } from '@/shared/lib/permissions';
import { vehicleTerminationReasonLabels } from '@/shared/utils/mappers';

import { FIXED_ASSETS_PATH } from '../constants';
import { formatAssetAmount, getFixedAssetLabel } from '../lib/labels';
import type { FixedAssetListItem } from './actions.server';

interface ColumnsProps {
  onEdit: (asset: FixedAssetListItem) => void;
  onDeactivate: (asset: FixedAssetListItem) => void;
  onReactivate: (asset: FixedAssetListItem) => void;
  permissions: ModulePermissions;
}

const depreciationStatusLabels = {
  ACTIVE: { label: 'Amortizando', variant: 'default' },
  SUSPENDED: { label: 'Suspendida', variant: 'secondary' },
  COMPLETED: { label: 'Finalizada', variant: 'outline' },
} as const;

export function getColumns({ onEdit, onDeactivate, onReactivate, permissions }: ColumnsProps) {
  const columns: ColumnDef<FixedAssetListItem>[] = [
    {
      accessorKey: 'description',
      meta: { title: 'Bien' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Bien" />,
      cell: ({ row }) => {
        const asset = row.original;
        const sub = [
          asset.internNumber && `N° ${asset.internNumber}`,
          asset.serie && `Serie ${asset.serie}`,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <Link href={`${FIXED_ASSETS_PATH}/${asset.id}`} className="block hover:underline">
            <span className="font-medium">{getFixedAssetLabel(asset)}</span>
            {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
          </Link>
        );
      },
    },
    {
      accessorKey: 'acquisitionDate',
      meta: { title: 'Fecha de alta' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Fecha de alta" />,
      cell: ({ row }) =>
        row.original.acquisitionDate
          ? moment.utc(row.original.acquisitionDate).format('DD/MM/YYYY')
          : '-',
    },
    {
      id: 'costCenter',
      meta: { title: 'Centro de costo' },
      header: 'Centro de costo',
      cell: ({ row }) => row.original.costCenter?.name ?? '-',
    },
    {
      accessorKey: 'price',
      meta: { title: 'Valor de origen' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Valor de origen" />,
      cell: ({ row }) => (
        <span className="tabular-nums">
          {formatAssetAmount(row.original.price, row.original.currency)}
        </span>
      ),
    },
    {
      id: 'bookValue',
      meta: { title: 'Valor residual' },
      header: 'Valor residual',
      cell: ({ row }) => {
        const dep = row.original.depreciation;
        if (!dep) return <span className="text-xs text-muted-foreground">Sin amortización</span>;
        const status = depreciationStatusLabels[dep.status];
        return (
          <div className="space-y-1">
            <span className="block tabular-nums">
              {formatAssetAmount(dep.currentBookValue, 'ARS')}
            </span>
            <Badge variant={status.variant}>{status.label}</Badge>
          </div>
        );
      },
    },
    {
      id: 'status',
      meta: { title: 'Estado' },
      header: 'Estado',
      cell: ({ row }) => {
        const asset = row.original;
        if (asset.isActive) return <Badge variant="outline">Activo</Badge>;
        return (
          <div className="space-y-1">
            <Badge variant="secondary">Baja</Badge>
            {asset.terminationReason && (
              <span className="block text-xs text-muted-foreground">
                {vehicleTerminationReasonLabels[asset.terminationReason]}
                {asset.terminationDate &&
                  ` · ${moment(asset.terminationDate).format('DD/MM/YYYY')}`}
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: 'actions',
      meta: { title: 'Acciones' },
      cell: ({ row }) => {
        const asset = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="h-8 w-8 p-0"
                data-testid={`fixed-asset-actions-${asset.id}`}
              >
                <span className="sr-only">Abrir menú</span>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`${FIXED_ASSETS_PATH}/${asset.id}`}>
                  <Eye className="mr-2 h-4 w-4" />
                  Ver y amortizar
                </Link>
              </DropdownMenuItem>
              {permissions.canUpdate && asset.isActive && (
                <DropdownMenuItem onClick={() => onEdit(asset)}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Editar
                </DropdownMenuItem>
              )}
              {permissions.canDelete && asset.isActive && (
                <DropdownMenuItem onClick={() => onDeactivate(asset)} className="text-destructive">
                  <XCircle className="mr-2 h-4 w-4" />
                  Dar de baja
                </DropdownMenuItem>
              )}
              {permissions.canUpdate && !asset.isActive && (
                <DropdownMenuItem onClick={() => onReactivate(asset)}>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Reactivar
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  return columns;
}
