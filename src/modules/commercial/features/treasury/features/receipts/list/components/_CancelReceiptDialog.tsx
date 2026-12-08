'use client';

import { useState } from 'react';
import { toast } from 'sonner';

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
import { cancelReceipt } from '../../actions.server';

interface Props {
  receiptId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: () => void;
}

export function CancelReceiptDialog({ receiptId, open, onOpenChange, onCancelled }: Props) {
  const [isCancelling, setIsCancelling] = useState(false);

  const handleCancel = async () => {
    if (!receiptId) return;

    setIsCancelling(true);
    try {
      await cancelReceipt(receiptId);
      toast.success('Recibo anulado. Ya podés cargar el recibo correcto.');
      onOpenChange(false);
      onCancelled();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al anular recibo');
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpenUnlessBusy(onOpenChange, isCancelling)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Anular recibo confirmado?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>Se deshace todo lo que generó el recibo:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Se registra un egreso en la caja o un débito en el banco por el monto cobrado.</li>
                <li>Las facturas vuelven a quedar con saldo pendiente.</li>
                <li>Si generó notas por diferencia de cambio sin CAE, también se anulan.</li>
                <li>Los cheques recibidos que siguen en cartera se anulan.</li>
                <li>El asiento contable se anula con un contraasiento.</li>
              </ul>
              <p>El recibo queda como anulado. Después cargá uno nuevo con los datos correctos.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isCancelling}>Volver</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              // Mantener el diálogo abierto mientras corre la anulación; se cierra al terminar
              event.preventDefault();
              void handleCancel();
            }}
            disabled={isCancelling}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isCancelling ? 'Anulando...' : 'Anular recibo'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function setOpenUnlessBusy(onOpenChange: (open: boolean) => void, busy: boolean) {
  return (next: boolean) => {
    if (busy && !next) return;
    onOpenChange(next);
  };
}
