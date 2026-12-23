'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { usePermissions } from '@/shared/hooks/usePermissions';

import { DataTable, type DataTableSearchParams, type DataTableFacetedFilterConfig } from '@/shared/components/common/DataTable';
import { VOUCHER_TYPE_LABELS, INVOICE_STATUS_LABELS } from '../../shared/validators';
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { _DocumentAttachment } from '@/modules/commercial/shared/components/_DocumentAttachment';
import { confirmInvoice, cancelInvoice, type getInvoices } from '../actions.server';
import { getColumns } from '../columns';
import { willAuthorizeWithArca } from '../../shared/arca-status';
import { _ArcaFailureDialog, type ArcaFailureInfo } from '@/modules/commercial/shared/components/_ArcaFailureDialog';

type Invoice = Awaited<ReturnType<typeof getInvoices>>[number];

interface FacetCounts {
  status: Record<string, number>;
  voucherType: Record<string, number>;
}

interface Props {
  data: Invoice[];
  totalRows: number;
  searchParams: DataTableSearchParams;
  facetCounts?: FacetCounts;
}

export function _InvoicesTable({ data, totalRows, searchParams, facetCounts }: Props) {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [attachDialogOpen, setAttachDialogOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [arcaFailure, setArcaFailure] = useState<ArcaFailureInfo | null>(null);
  const goesToArca = selectedInvoice
    ? willAuthorizeWithArca({ cae: selectedInvoice.cae, afipEnabled: selectedInvoice.pointOfSale.afipEnabled })
    : false;

  const handleConfirmInvoice = async () => {
    if (!selectedInvoice) return;

    setIsProcessing(true);
    try {
      const result = await confirmInvoice(selectedInvoice.id);
      if (!result.success) {
        setConfirmDialogOpen(false);
        // Todo lo que viene de ARCA se muestra en un diálogo para poder leerlo
        if (goesToArca || result.arca) setArcaFailure({ error: result.error, arca: result.arca });
        else toast.error(result.error);
        return;
      }
      toast.success(
        goesToArca && result.cae
          ? `Factura autorizada por ARCA: ${result.fullNumber} · CAE ${result.cae}`
          : 'Factura confirmada y stock descontado correctamente',
      );
      setConfirmDialogOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al confirmar la factura');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelInvoice = async () => {
    if (!selectedInvoice) return;

    setIsProcessing(true);
    try {
      const result = await cancelInvoice(selectedInvoice.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Factura anulada correctamente');
      setCancelDialogOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al anular la factura');
    } finally {
      setIsProcessing(false);
    }
  };

  const canUpdate = hasPermission('commercial.invoices', 'update');
  const canApprove = hasPermission('commercial.invoices', 'approve');
  const canDelete = hasPermission('commercial.invoices', 'delete');

  const facetedFilters: DataTableFacetedFilterConfig[] = useMemo(
    () => [
      {
        columnId: 'fullNumber',
        title: 'Número',
        type: 'text' as const,
        placeholder: 'Buscar por número...',
      },
      {
        columnId: 'customer_name',
        title: 'Cliente',
        type: 'text' as const,
        placeholder: 'Buscar por cliente...',
      },
      {
        columnId: 'status',
        title: 'Estado',
        options: Object.entries(INVOICE_STATUS_LABELS).map(([value, label]) => ({
          label,
          value,
        })),
        externalCounts: facetCounts?.status ? new Map(Object.entries(facetCounts.status)) : undefined,
      },
      {
        columnId: 'voucherType',
        title: 'Tipo',
        options: Object.entries(VOUCHER_TYPE_LABELS).map(([value, label]) => ({
          label,
          value,
        })),
        externalCounts: facetCounts?.voucherType ? new Map(Object.entries(facetCounts.voucherType)) : undefined,
      },
      {
        columnId: 'issueDate',
        title: 'Fecha',
        type: 'dateRange' as const,
      },
    ],
    [facetCounts]
  );

  const columns = useMemo(
    () =>
      getColumns({
        onView: (invoice) => {
          router.push(`/dashboard/commercial/invoices/${invoice.id}`);
        },
        onEdit: canUpdate
          ? (invoice) => {
              router.push(`/dashboard/commercial/invoices/${invoice.id}/edit`);
            }
          : undefined,
        onConfirm: canApprove
          ? (invoice) => {
              setSelectedInvoice(invoice);
              setConfirmDialogOpen(true);
            }
          : undefined,
        onCancel: canDelete
          ? (invoice) => {
              setSelectedInvoice(invoice);
              setCancelDialogOpen(true);
            }
          : undefined,
        onAttach: (invoice) => {
          setSelectedInvoice(invoice);
          setAttachDialogOpen(true);
        },
      }),
    [canUpdate, canApprove, canDelete]
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={data}
        totalRows={totalRows}
        searchParams={searchParams}
        showSearch={false}
        facetedFilters={facetedFilters}
        tableId="commercial-sales-invoices"
        showFilterToggle
      />

      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Confirmar factura?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción confirmará la factura{' '}
              <strong>{selectedInvoice?.fullNumber}</strong> y descontará el stock de los
              productos que no se hayan entregado con remito. Esta acción no se puede deshacer.
            </AlertDialogDescription>
            {goesToArca && (
              <p className="text-sm text-muted-foreground" data-testid="confirm-arca-notice">
                Se va a autorizar en ARCA y recibirá número oficial y CAE. Después no se puede anular: se corrige
                con nota de crédito.
              </p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isProcessing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmInvoice} disabled={isProcessing}>
              {isProcessing ? 'Confirmando...' : 'Confirmar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <_ArcaFailureDialog failure={arcaFailure} onClose={() => setArcaFailure(null)} />

      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Anular factura?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción anulará la factura <strong>{selectedInvoice?.fullNumber}</strong>.
              Si estaba confirmada, también se revierten el stock y el asiento contable. Los remitos
              facturados vuelven a quedar aceptados.
              Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isProcessing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelInvoice}
              disabled={isProcessing}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isProcessing ? 'Anulando...' : 'Anular'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={attachDialogOpen} onOpenChange={setAttachDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Documento Adjunto - {selectedInvoice?.fullNumber}
            </DialogTitle>
          </DialogHeader>
          {selectedInvoice && (
            <_DocumentAttachment
              documentType="sales-invoice"
              documentId={selectedInvoice.id}
              companyId={selectedInvoice.companyId}
              companyName={selectedInvoice.company.name}
              documentNumber={selectedInvoice.fullNumber}
              hasDocument={!!selectedInvoice.documentUrl}
              documentUrl={selectedInvoice.documentUrl}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
