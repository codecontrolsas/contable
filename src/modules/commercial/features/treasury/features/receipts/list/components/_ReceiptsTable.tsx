'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DataTable, type DataTableSearchParams, type DataTableFacetedFilterConfig } from '@/shared/components/common/DataTable';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { confirmReceipt, deleteReceipt } from '../../actions.server';
import type { ReceiptListItem } from '../../../../shared/types';
import { RECEIPT_STATUS_LABELS } from '../../../../shared/validators';
import { getColumns } from '../columns';
import { ReceiptDetailModal } from './_ReceiptDetailModal';
import { EditReceiptModal } from './_EditReceiptModal';
import { CreateReceiptModal } from './_CreateReceiptModal';
import { CancelReceiptDialog } from './_CancelReceiptDialog';
import { useConfirmWithMovement } from '../../../../shared/hooks/useConfirmWithMovement';
import { _MovementChoiceDialog } from '../../../../shared/components/_MovementChoiceDialog';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { _ArcaFailureDialog, type ArcaFailureInfo } from '@/modules/commercial/shared/components/_ArcaFailureDialog';

interface Props {
  data: ReceiptListItem[];
  totalRows: number;
  searchParams: DataTableSearchParams;
}

export function _ReceiptsTable({ data, totalRows, searchParams }: Props) {
  const router = useRouter();
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [arcaFailure, setArcaFailure] = useState<ArcaFailureInfo | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const { hasPermission } = usePermissions();

  const { start: startConfirm, busy: isConfirming, dialogProps: movementDialogProps } = useConfirmWithMovement({
    kind: 'RECEIPT',
    confirm: confirmReceipt,
    successMessage: 'Recibo confirmado correctamente',
    errorMessage: 'Error al confirmar recibo',
    onDone: () => router.refresh(),
    // Falló la autorización de ND/NC por diferencia de cambio en ARCA: no se confirmó nada
    onFailure: (failure) => {
      if (!('arcaFailure' in failure)) return false;
      setArcaFailure(failure.arcaFailure);
      return true;
    },
  });

  const handleConfirm = async () => {
    if (!selectedReceiptId) return;
    const id = selectedReceiptId;
    setConfirmDialogOpen(false);
    setSelectedReceiptId(null);
    await startConfirm(id);
  };

  const handleDelete = async () => {
    if (!selectedReceiptId) return;

    setIsDeleting(true);
    try {
      await deleteReceipt(selectedReceiptId);
      toast.success('Recibo eliminado correctamente');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al eliminar recibo');
    } finally {
      setIsDeleting(false);
      setDeleteDialogOpen(false);
      setSelectedReceiptId(null);
    }
  };

  const canCreate = hasPermission('commercial.treasury.receipts', 'create');
  const canEdit = hasPermission('commercial.treasury.receipts', 'update');
  const canApprove = hasPermission('commercial.treasury.receipts', 'approve');
  const canDelete = hasPermission('commercial.treasury.receipts', 'delete');

  const facetedFilters: DataTableFacetedFilterConfig[] = useMemo(
    () => [
      {
        columnId: 'fullNumber',
        title: 'Número',
        type: 'text' as const,
        placeholder: 'Buscar por número...',
      },
      {
        columnId: 'customer',
        title: 'Cliente',
        type: 'text' as const,
        placeholder: 'Buscar por cliente...',
      },
      {
        columnId: 'date',
        title: 'Fecha',
        type: 'dateRange' as const,
      },
      {
        columnId: 'status',
        title: 'Estado',
        options: Object.entries(RECEIPT_STATUS_LABELS).map(([value, label]) => ({
          label,
          value,
        })),
      },
    ],
    []
  );

  const columns = useMemo(
    () =>
      getColumns({
        onViewDetail: (receipt) => {
          setSelectedReceiptId(receipt.id);
          setDetailModalOpen(true);
        },
        onEdit: (receipt) => {
          setSelectedReceiptId(receipt.id);
          setEditModalOpen(true);
        },
        onConfirm: (receipt) => {
          setSelectedReceiptId(receipt.id);
          setConfirmDialogOpen(true);
        },
        onDelete: (receipt) => {
          setSelectedReceiptId(receipt.id);
          setDeleteDialogOpen(true);
        },
        onCancel: (receipt) => {
          setSelectedReceiptId(receipt.id);
          setCancelDialogOpen(true);
        },
        canEdit,
        canApprove,
        canDelete,
      }),
    [canEdit, canApprove, canDelete]
  );

  return (
    <>
      <_ArcaFailureDialog failure={arcaFailure} onClose={() => setArcaFailure(null)} />
      <DataTable
        columns={columns}
        data={data}
        totalRows={totalRows}
        searchParams={searchParams}
        showSearch={false}
        facetedFilters={facetedFilters}
        tableId="commercial-receipts"
        showFilterToggle
        toolbarActions={canCreate ? <CreateReceiptModal onSuccess={() => router.refresh()} /> : undefined}
      />

      {/* Diálogo de Confirmación */}
      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Confirmar recibo?</AlertDialogTitle>
            <AlertDialogDescription>
              Al confirmar el recibo se registrarán los movimientos de caja/banco y se actualizará el estado de las
              facturas. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isConfirming}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm} disabled={isConfirming}>
              {isConfirming ? 'Confirmando...' : 'Confirmar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {movementDialogProps.open && <_MovementChoiceDialog {...movementDialogProps} />}

      {/* Diálogo de Eliminación */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar recibo?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará permanentemente el recibo y todos sus registros asociados.
              Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CancelReceiptDialog
        receiptId={selectedReceiptId}
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        onCancelled={() => {
          setSelectedReceiptId(null);
          router.refresh();
        }}
      />

      {/* Modal de Detalle */}
      <ReceiptDetailModal
        receiptId={selectedReceiptId}
        open={detailModalOpen}
        onOpenChange={setDetailModalOpen}
      />

      {/* Modal de Edición */}
      <EditReceiptModal
        receiptId={selectedReceiptId}
        open={editModalOpen}
        onOpenChange={setEditModalOpen}
      />
    </>
  );
}
