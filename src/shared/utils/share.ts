const OTHERS_LABEL = 'Otros';

export interface ShareItem {
  name: string;
  total: number;
}

export interface PieSlice extends ShareItem {
  share: number;
  /** Cuántos quedaron agrupados en "Otros"; 0 si la porción es de uno solo */
  groupedCount: number;
}

export function isCreditNoteType(voucherType: string): boolean {
  return voucherType.startsWith('NOTA_CREDITO');
}

/** Las notas de crédito se guardan en positivo, pero restan de lo vendido o comprado. */
export function signedVoucherAmount(voucherType: string, amount: number): number {
  return isCreditNoteType(voucherType) ? 0 - amount : amount;
}

/**
 * Agrega a cada ítem su porcentaje del total. Quien queda en cero o negativo (más notas de
 * crédito que facturas) no participa: su share es null y no achica el total de los demás.
 */
export function withShare<T extends { total: number }>(
  items: T[]
): Array<T & { share: number | null }> {
  const base = items.reduce((sum, item) => sum + Math.max(item.total, 0), 0);
  return items.map((item) => ({
    ...item,
    share: item.total > 0 ? (item.total / base) * 100 : null,
  }));
}

/** Porciones de mayor a menor: las primeras `maxNamed` con nombre y el resto en "Otros". */
export function buildPieSlices(items: ShareItem[], maxNamed: number): PieSlice[] {
  const slices = withShare(items)
    .flatMap(({ name, total, share }) =>
      share === null ? [] : [{ name, total, share, groupedCount: 0 }]
    )
    .sort((a, b) => b.total - a.total);

  if (slices.length <= maxNamed + 1) return slices;

  const rest = slices.slice(maxNamed);
  return [
    ...slices.slice(0, maxNamed),
    {
      name: OTHERS_LABEL,
      total: rest.reduce((sum, slice) => sum + slice.total, 0),
      share: rest.reduce((sum, slice) => sum + slice.share, 0),
      groupedCount: rest.length,
    },
  ];
}
