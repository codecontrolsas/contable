import type { ProductSelectItem } from '../list/actions.server';
import type { PurchaseInvoiceLineInput } from './validators';

export type CatalogFields = Pick<PurchaseInvoiceLineInput, 'description' | 'unitCost' | 'vatRate'>;

/**
 * Valores del catálogo que toma una línea al elegirle un producto. En una línea leída de una
 * factura vale lo impreso: solo se completa lo que está vacío o lo que había completado (`filled`)
 * el producto elegido antes.
 */
export function catalogValues(
  line: CatalogFields & Pick<PurchaseInvoiceLineInput, 'printedSubtotal'>,
  product: Pick<ProductSelectItem, 'name' | 'costPrice' | 'vatRate'>,
  isFromReading: boolean,
  filled: Partial<CatalogFields> = {}
): Partial<CatalogFields> {
  // Un importe que no se leyó llega como costo 0 y sin importe impreso.
  const hasUnitCost =
    line.unitCost !== '' && (Number(line.unitCost) > 0 || line.printedSubtotal !== undefined);
  const keeps = (field: keyof CatalogFields, hasValue: boolean) =>
    isFromReading && hasValue && line[field] !== filled[field];
  return {
    ...(!keeps('description', line.description.trim() !== '') && { description: product.name }),
    ...(!keeps('unitCost', hasUnitCost) && { unitCost: product.costPrice.toString() }),
    ...(!keeps('vatRate', line.vatRate !== '') && { vatRate: product.vatRate.toString() }),
  };
}
