'use client';

import { Calculator, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { DataTable, type DataTableSearchParams } from '@/shared/components/common/DataTable';
import { Button } from '@/shared/components/ui/button';
import type { ModulePermissions } from '@/shared/lib/permissions';

import type { FixedAssetListItem, FixedAssetStatusTab } from '../actions.server';
import { getColumns } from '../columns';
import { _BulkDepreciationDialog } from './_BulkDepreciationDialog';
import { _DeactivateFixedAssetDialog } from './_DeactivateFixedAssetDialog';
import { _FixedAssetFormModal } from './_FixedAssetFormModal';

interface Props {
  data: FixedAssetListItem[];
  totalRows: number;
  searchParams: DataTableSearchParams;
  permissions: ModulePermissions;
  tab: FixedAssetStatusTab;
}

export function _FixedAssetsDataTable({ data, totalRows, searchParams, permissions, tab }: Props) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FixedAssetListItem | null>(null);
  const [statusTarget, setStatusTarget] = useState<FixedAssetListItem | null>(null);
  const [statusMode, setStatusMode] = useState<'deactivate' | 'reactivate'>('deactivate');
  const [bulkOpen, setBulkOpen] = useState(false);

  const columns = useMemo(
    () =>
      getColumns({
        permissions,
        onEdit: (asset) => {
          setEditing(asset);
          setFormOpen(true);
        },
        onDeactivate: (asset) => {
          setStatusMode('deactivate');
          setStatusTarget(asset);
        },
        onReactivate: (asset) => {
          setStatusMode('reactivate');
          setStatusTarget(asset);
        },
      }),
    [permissions]
  );

  const toolbarActions = (
    <div className="flex gap-2">
      {permissions.canUpdate && (
        <Button
          variant="outline"
          onClick={() => setBulkOpen(true)}
          data-testid="fixed-assets-bulk-depreciation"
        >
          <Calculator className="mr-2 h-4 w-4" />
          <span className="hidden sm:inline">Contabilizar amortizaciones</span>
          <span className="sm:hidden">Amortizar</span>
        </Button>
      )}
      {permissions.canCreate && (
        <Button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          data-testid="new-fixed-asset-button"
        >
          <Plus className="mr-2 h-4 w-4" />
          <span className="hidden sm:inline">Nuevo bien</span>
          <span className="sm:hidden">Nuevo</span>
        </Button>
      )}
    </div>
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={data}
        totalRows={totalRows}
        searchParams={searchParams}
        searchPlaceholder="Buscar por descripción, N° interno o serie..."
        emptyMessage={
          tab === 'active' ? 'No hay bienes de uso registrados' : 'No hay bienes dados de baja'
        }
        tableId={`accounting-fixed-assets-${tab}`}
        toolbarActions={toolbarActions}
        data-testid="fixed-assets-table"
      />

      <_FixedAssetFormModal
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        asset={editing}
      />

      <_DeactivateFixedAssetDialog
        asset={statusTarget}
        mode={statusMode}
        onOpenChange={(open) => !open && setStatusTarget(null)}
      />

      {permissions.canUpdate && (
        <_BulkDepreciationDialog open={bulkOpen} onOpenChange={setBulkOpen} />
      )}
    </>
  );
}
