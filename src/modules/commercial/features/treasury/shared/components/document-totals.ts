// Regla de habilitación del botón de guardar según el ajuste por redondeo calculado.
// adjustmentCents es null cuando la diferencia supera la tolerancia de $1.
export function canSubmitTotals(args: {
  hasPayments: boolean;
  hasWithholdings: boolean;
  adjustmentCents: number | null;
}): boolean {
  const { hasPayments, hasWithholdings, adjustmentCents } = args;
  // Sin pagos ni retenciones el documento queda pendiente de vincular
  if (!hasPayments && !hasWithholdings) return true;
  return adjustmentCents !== null;
}
