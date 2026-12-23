'use client';

import { formatCurrency } from '@/shared/utils/formatters';
import { cn } from '@/shared/lib/utils';
import { ROUNDING_TOLERANCE_MESSAGE } from '../rounding';

interface DocumentTotalsSummaryProps {
  itemsLabel: string;
  totalItems: number;
  totalPayments: number;
  totalWithholdings: number;
  hasPayments: boolean;
  hasWithholdings: boolean;
  // null = la diferencia supera la tolerancia de redondeo
  adjustmentCents: number | null;
}

function Amount({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <span className="text-muted-foreground">{label}</span>
      <p className={cn('text-base font-semibold', className)}>{value}</p>
    </div>
  );
}

// Resumen de totales de OP y recibos: items vs pagos + retenciones, con ajuste por redondeo
export function DocumentTotalsSummary({
  itemsLabel,
  totalItems,
  totalPayments,
  totalWithholdings,
  hasPayments,
  hasWithholdings,
  adjustmentCents,
}: DocumentTotalsSummaryProps) {
  if (!hasPayments && !hasWithholdings) {
    return (
      <div className="space-y-1 text-sm">
        <Amount label={itemsLabel} value={formatCurrency(totalItems)} />
        <p className="text-xs text-muted-foreground">Sin pagos — podrá vincular desde conciliación bancaria</p>
      </div>
    );
  }

  const hasAdjustment = adjustmentCents !== null && adjustmentCents !== 0;
  // Con diferencia fuera de tolerancia se informa el monto real, sin signo
  const difference = totalItems - totalPayments - totalWithholdings;

  return (
    <div className="space-y-1 text-sm">
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Amount label={itemsLabel} value={formatCurrency(totalItems)} />
        {hasPayments && <Amount label="Total Pagos" value={formatCurrency(totalPayments)} />}
        {hasWithholdings && <Amount label="Retenciones" value={formatCurrency(totalWithholdings)} />}
        {adjustmentCents === null && (
          <Amount label="Diferencia" value={formatCurrency(Math.abs(difference))} className="text-destructive" />
        )}
        {adjustmentCents === 0 && <Amount label="Diferencia" value={formatCurrency(0)} className="text-green-600" />}
        {hasAdjustment && (
          <Amount
            label="Ajuste por redondeo"
            value={formatCurrency(adjustmentCents / 100)}
            className="text-amber-600"
          />
        )}
      </div>
      {hasAdjustment && <p className="text-xs text-muted-foreground">Se registra como ajuste por redondeo</p>}
      {adjustmentCents === null && <p className="text-xs text-destructive">{ROUNDING_TOLERANCE_MESSAGE}</p>}
    </div>
  );
}
