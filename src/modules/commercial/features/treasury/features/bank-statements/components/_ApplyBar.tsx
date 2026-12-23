'use client';

import { Loader2 } from 'lucide-react';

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
import { Button } from '@/shared/components/ui/button';
import { formatCurrency } from '@/shared/utils/formatters';
import { useState } from 'react';

interface Props {
  reconciled: number;
  created: number;
  /** Diferencia del control de saldos; con valor, aplicar pide confirmarla. */
  mismatchDifference: number | null;
  incomplete: number;
  applying: boolean;
  canApply: boolean;
  onApply: (balanceConfirmed: boolean) => void;
}

/** Barra de aplicar: si el saldo no cierra, primero confirma la diferencia. */
export function _ApplyBar({ reconciled, created, mismatchDifference, incomplete, applying, canApply, onApply }: Props) {
  const [confirming, setConfirming] = useState(false);
  const mismatch = mismatchDifference !== null;
  const nothing = reconciled + created === 0;

  return (
    <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-md border bg-background p-4 shadow-sm">
      <div>
        <p className="font-medium">
          Aplicar: {reconciled} conciliados, {created} nuevos
        </p>
        {incomplete > 0 && (
          <p className="text-sm text-destructive">
            Elegí la cuenta contable de {incomplete} {incomplete === 1 ? 'renglón' : 'renglones'} para poder aplicar.
          </p>
        )}
      </div>
      <Button
        type="button"
        disabled={!canApply || applying || nothing || incomplete > 0}
        onClick={() => (mismatch ? setConfirming(true) : onApply(false))}
      >
        {applying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Aplicar resumen
      </Button>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>El saldo del resumen no cierra</AlertDialogTitle>
            <AlertDialogDescription>
              La diferencia es de {formatCurrency(mismatchDifference)}. Puede haber un renglón mal leído o faltante. ¿Querés
              aplicar el resumen igual?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver a revisar</AlertDialogCancel>
            <AlertDialogAction onClick={() => onApply(true)}>Aplicar igual</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
