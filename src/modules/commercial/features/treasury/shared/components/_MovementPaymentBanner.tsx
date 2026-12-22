'use client';

import moment from 'moment';
import { Landmark } from 'lucide-react';

import { formatCurrency } from '@/shared/utils/formatters';
import type { MovementPrefill } from '../bank-movement-usage/types';

interface Props {
  movement: MovementPrefill;
  /** Número visible del pago dentro del formulario (Pago 1, Pago 2…) */
  paymentNumber: number;
}

/** Pago bloqueado: muestra el movimiento bancario que toma el documento. */
export function _MovementPaymentBanner({ movement, paymentNumber }: Props) {
  return (
    <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/30">
      <div className="flex items-center gap-2 font-medium">
        <Landmark className="h-4 w-4 shrink-0" />
        <span>Pago {paymentNumber} · Transferencia</span>
      </div>
      <p className="mt-1">
        Usa el movimiento del {moment(movement.date).format('DD/MM/YYYY')} · {movement.description} ·{' '}
        {formatCurrency(movement.amount)}
      </p>
      {movement.ownEntryNumber !== null && (
        <p className="mt-1 text-amber-700 dark:text-amber-400">
          Se va a revertir el asiento N° {movement.ownEntryNumber} del movimiento
        </p>
      )}
    </div>
  );
}
