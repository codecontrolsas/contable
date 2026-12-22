'use client';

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
import { formatCurrency } from '@/shared/utils/formatters';
import type { TotalCheck } from '@/modules/commercial/shared/document-reading/types';

interface TotalMismatchDialogProps {
  /** null: cerrado. */
  check: TotalCheck | null;
  /** Moneda de los importes comparados (por defecto, pesos). */
  currency?: string;
  /** Los importes se convirtieron a pesos desde otra moneda. */
  isForeign?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirmación antes de guardar una factura cuyo total no coincide con el impreso. */
export function _TotalMismatchDialog({
  check,
  currency = 'ARS',
  isForeign = false,
  onConfirm,
  onClose,
}: TotalMismatchDialogProps) {
  return (
    <AlertDialog open={check !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>El total no coincide con el impreso</AlertDialogTitle>
          {check && (
            <AlertDialogDescription>
              El total calculado es {formatCurrency(check.calculated, currency)} y el impreso{' '}
              {formatCurrency(check.printed, currency)}: hay{' '}
              {formatCurrency(check.difference, currency)} de diferencia.
              {isForeign &&
                ' En una factura en moneda extranjera, una diferencia chica puede venir de la conversión a pesos.'}{' '}
              ¿Querés guardarla con el total calculado?
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Volver a revisar</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Guardar igual</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
