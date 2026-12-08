/**
 * Totales de recibos con facturas en moneda de referencia (ej. USD).
 * Lo que paga el cliente = lo imputado a facturas + las diferencias de cambio a favor de la empresa
 * (esas se cancelan con la ND que se genera al confirmar). Una diferencia a favor del cliente ya
 * está descontada de lo imputado y se compensa con una NC.
 */
import {
  computeReceiptItemExchange,
  pendingForeign,
  roundMoney,
} from '@/modules/commercial/shared/exchange-difference';

const toCents = (value: string | number | undefined | null) => {
  const n = typeof value === 'number' ? value : parseFloat(value ?? '');
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/** Total que debe cubrirse con pagos + retenciones */
export function receiptTotal(items: Array<{ amount: string; exchangeDifference?: string | number | null }>): number {
  const cents = items.reduce(
    (sum, item) => sum + toCents(item.amount) + Math.max(toCents(item.exchangeDifference), 0),
    0,
  );
  return cents / 100;
}

export interface ReceiptInvoiceBalance {
  fullNumber: string;
  currency: string;
  total: number;
  pendingAmount: number;
  exchangeRate: number | null;
  foreignTotal: number | null;
}

export interface ResolvedReceiptItem {
  amount: number;
  exchangeRate: number | null;
  foreignAmount: number | null;
  exchangeDifference: number | null;
}

const formatUsd = (value: number) =>
  value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Importe a imputar de un ítem de recibo. Para facturas en moneda de referencia se recalcula en el
 * servidor desde el saldo de la factura, el monto en USD y el TC de cobro.
 */
export function resolveReceiptItem(
  invoice: ReceiptInvoiceBalance,
  item: { amount: string; foreignAmount?: string; paymentRate?: string },
): ResolvedReceiptItem {
  if (invoice.currency === 'ARS' || invoice.exchangeRate == null || invoice.foreignTotal == null) {
    return { amount: parseFloat(item.amount), exchangeRate: null, foreignAmount: null, exchangeDifference: null };
  }

  const paymentRate = parseFloat(item.paymentRate ?? '');
  if (!(paymentRate > 0)) {
    throw new Error(`Ingresá el tipo de cambio de cobro de la factura ${invoice.fullNumber}`);
  }

  const pending = pendingForeign({
    total: invoice.total,
    pendingArs: invoice.pendingAmount,
    foreignTotal: invoice.foreignTotal,
    exchangeRate: invoice.exchangeRate,
  });
  const foreignAmount = roundMoney(parseFloat(item.foreignAmount ?? ''));
  if (!(foreignAmount > 0)) {
    throw new Error(`Ingresá cuántos ${invoice.currency} se cancelan de la factura ${invoice.fullNumber}`);
  }
  if (foreignAmount > pending) {
    throw new Error(`La factura ${invoice.fullNumber} tiene pendientes ${invoice.currency} ${formatUsd(pending)}`);
  }

  const result = computeReceiptItemExchange({
    foreignAmount,
    pendingForeign: pending,
    pendingArs: invoice.pendingAmount,
    issueRate: invoice.exchangeRate,
    paymentRate,
  });

  return {
    amount: result.amount,
    exchangeRate: paymentRate,
    foreignAmount,
    exchangeDifference: result.difference,
  };
}
