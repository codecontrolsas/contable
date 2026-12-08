/**
 * Lógica pura para anular asientos generados por comprobantes comerciales.
 * Separada de index.ts para poder testearla sin base de datos.
 */

export interface ReversibleLine {
  accountId: string;
  debit: number;
  credit: number;
  description: string | null;
  customerId: string | null;
  supplierId: string | null;
  costCenterId: string | null;
  currency: string;
  originalAmount: number | null;
  exchangeRate: number | null;
}

export interface ReversalLine {
  accountId: string;
  debit: number;
  credit: number;
  description: string;
  customerId?: string;
  supplierId?: string;
  costCenterId?: string;
  currency?: string;
  originalAmount?: number;
  exchangeRate?: number;
}

/**
 * Invierte debe y haber de cada línea, conservando cuenta, auxiliares y moneda.
 * La suma del contraasiento queda balanceada si la del original lo estaba.
 */
export function buildReversalLines(lines: ReversibleLine[], fallbackDescription: string): ReversalLine[] {
  return lines.map((line) => ({
    accountId: line.accountId,
    debit: line.credit,
    credit: line.debit,
    description: line.description ?? fallbackDescription,
    customerId: line.customerId ?? undefined,
    supplierId: line.supplierId ?? undefined,
    costCenterId: line.costCenterId ?? undefined,
    currency: line.currency,
    originalAmount: line.originalAmount ?? undefined,
    exchangeRate: line.exchangeRate ?? undefined,
  }));
}
