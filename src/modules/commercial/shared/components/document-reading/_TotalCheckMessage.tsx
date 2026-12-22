'use client';

import { CircleCheck, TriangleAlert } from 'lucide-react';
import { formatCurrency } from '@/shared/utils/formatters';
import type { TotalCheck } from '@/modules/commercial/shared/document-reading/types';

interface TotalCheckMessageProps {
  /** null: el total impreso no se conoce. */
  check: TotalCheck | null;
  /** Qué revisar si no coincide: "Revisá las líneas y las percepciones." */
  reviewHint: string;
  currency?: string;
  /** Si una diferencia de redondeo se ajusta al guardar (en pesos) o solo se compara. */
  adjusts?: boolean;
}

/** Resultado de comparar el total calculado con el impreso. */
export function _TotalCheckMessage({
  check,
  reviewHint,
  currency = 'ARS',
  adjusts = true,
}: TotalCheckMessageProps) {
  if (!check) {
    return (
      <p className="text-sm text-muted-foreground">
        No pudimos leer el total impreso. Si lo cargás, lo comparamos con el calculado.
      </p>
    );
  }
  const difference = formatCurrency(check.difference, currency);
  if (check.matches) {
    return (
      <p className="flex items-start gap-1.5 text-sm text-green-700 dark:text-green-400">
        <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
        {check.difference === 0
          ? 'Coincide con el total calculado.'
          : adjusts
            ? `Coincide: ajustamos ${difference} de redondeo.`
            : `Coincide salvo ${difference} de redondeo.`}
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      Hay {difference} de diferencia con el total calculado. {reviewHint}
    </p>
  );
}
