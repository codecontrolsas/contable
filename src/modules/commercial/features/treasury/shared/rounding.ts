// Regla única del ajuste por redondeo en OP y recibos de cobro.
// Los resúmenes cargados con IA traen montos con centavos y el pago real suele ser redondeado:
// se tolera hasta $1 de diferencia entre lo imputado y lo pagado (+ retenciones).

export const ROUNDING_TOLERANCE_CENTS = 100;

export const ROUNDING_TOLERANCE_MESSAGE = 'La diferencia entre facturas y pagos + retenciones supera $1 de redondeo';

// Convierte un monto a centavos enteros evitando errores de punto flotante
// Un valor no numérico (ej: '1,5') da NaN; las funciones de ajuste lo tratan como inválido (null)
export function toCents(value: string | number): number {
  if (value === '') return 0;
  return Math.round(Number(value) * 100);
}

/**
 * Ajuste por redondeo en centavos: imputado − (pagos + retenciones).
 * Positivo = se cobró/pagó de menos; negativo = de más.
 * Devuelve null si la diferencia supera la tolerancia.
 */
export function computeRoundingAdjustmentCents(args: {
  itemsCents: number;
  paymentsCents: number;
  withholdingsCents: number;
}): number | null {
  const { itemsCents, paymentsCents, withholdingsCents } = args;
  // Cualquier entrada no finita (monto mal tipeado) es inválida
  if (![itemsCents, paymentsCents, withholdingsCents].every(Number.isFinite)) return null;
  const adjustment = itemsCents - (paymentsCents + withholdingsCents);
  return Math.abs(adjustment) > ROUNDING_TOLERANCE_CENTS ? null : adjustment;
}

// Atajo para schemas y formularios: recibe el total imputado en pesos y los montos como string
export function documentAdjustmentCents(args: {
  itemsTotal: number;
  payments: { amount: string }[];
  withholdings: { amount: string }[];
}): number | null {
  const { itemsTotal, payments, withholdings } = args;
  // Sin pagos ni retenciones el documento queda pendiente de vincular: no hay ajuste
  if (payments.length === 0 && withholdings.length === 0) return 0;
  return computeRoundingAdjustmentCents({
    itemsCents: toCents(itemsTotal),
    paymentsCents: payments.reduce((sum, p) => sum + toCents(p.amount), 0),
    withholdingsCents: withholdings.reduce((sum, w) => sum + toCents(w.amount), 0),
  });
}
