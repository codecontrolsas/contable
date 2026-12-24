'use client';

import { Button } from '@/shared/components/ui/button';

interface Props {
  number: string;
  /** Sin él (sin permiso para mover) solo se muestra el aviso. */
  onMarkWon?: () => void;
  disabled?: boolean;
}

/** Aviso de presupuesto aceptado en una oportunidad abierta: sugiere marcarla como ganada (no lo hace solo). */
export function _AcceptedQuoteBanner({ number, onMarkWon, disabled }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">
      <p>Presupuesto {number} aceptado — ¿marcar como ganada?</p>
      {onMarkWon && (
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onMarkWon}>
          Marcar ganada
        </Button>
      )}
    </div>
  );
}
