'use client';

import { useState } from 'react';
import moment from 'moment';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/shared/components/ui/radio-group';
import type { MovementChoices, PaymentMovementOptions } from '../bank-movement-usage/types';
import { isMovementChoiceComplete, NEW_MOVEMENT, toMovementChoices, type MovementSelection } from './movement-choice';

interface Props {
  open: boolean;
  options: PaymentMovementOptions[];
  busy: boolean;
  onConfirm: (choices: MovementChoices) => void;
  onCancel: () => void;
}

const formatAmount = (n: number) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n);

export function _MovementChoiceDialog({ open, options, busy, onConfirm, onCancel }: Props) {
  const [selection, setSelection] = useState<MovementSelection>({});
  const complete = isMovementChoiceComplete(options, selection);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onCancel()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Movimientos del banco</DialogTitle>
          <DialogDescription>
            Elegí si usás un movimiento que ya está cargado o si se crea uno nuevo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {options.map((option) => {
            const chosen = option.candidates.find((c) => c.id === selection[option.paymentId]);
            return (
              <div key={option.paymentId} className="space-y-2">
                <p className="text-sm font-medium">
                  Ya hay un movimiento que coincide con la transferencia de {formatAmount(option.amount)}:
                </p>
                <p className="text-xs text-muted-foreground">{option.bankLabel}</p>
                <RadioGroup
                  value={selection[option.paymentId] ?? ''}
                  onValueChange={(value) => setSelection((prev) => ({ ...prev, [option.paymentId]: value }))}
                >
                  {option.candidates.map((c) => {
                    const id = `${option.paymentId}-${c.id}`;
                    return (
                      <div key={c.id} className="flex items-start gap-2">
                        <RadioGroupItem value={c.id} id={id} className="mt-0.5" />
                        <Label htmlFor={id} className="text-sm font-normal leading-snug">
                          {moment(c.date).format('DD/MM')} {c.description} —{' '}
                          {c.fromStatement ? 'resumen' : 'cargado a mano o importado'}
                        </Label>
                      </div>
                    );
                  })}
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value={NEW_MOVEMENT} id={`${option.paymentId}-new`} />
                    <Label htmlFor={`${option.paymentId}-new`} className="text-sm font-normal">
                      Crear un movimiento nuevo
                    </Label>
                  </div>
                </RadioGroup>
                {chosen?.ownEntryNumber != null && (
                  <p className="text-xs text-amber-600">
                    Se va a revertir el asiento N° {chosen.ownEntryNumber} del movimiento
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => onConfirm(toMovementChoices(selection))} disabled={!complete || busy}>
            {busy ? 'Confirmando...' : 'Confirmar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
