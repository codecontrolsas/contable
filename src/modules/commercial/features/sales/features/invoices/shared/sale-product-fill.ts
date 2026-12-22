import type { InvoiceFormData } from './types';
import type { SaleProductItem } from './sale-from-reading';

type SaleLine = InvoiceFormData['lines'][number];
export type SaleCatalogFields = Pick<SaleLine, 'description' | 'unitPrice' | 'vatRate'>;

/**
 * Valores del catálogo que toma una línea al elegirle un producto. En una línea leída de una
 * factura vale lo impreso: solo se completa lo que está vacío o lo que había completado (`filled`)
 * el producto elegido antes.
 */
export function saleCatalogValues(
  line: SaleCatalogFields,
  product: Pick<SaleProductItem, 'name' | 'salePrice' | 'vatRate'>,
  isFromReading: boolean,
  filled: Partial<SaleCatalogFields> = {}
): Partial<SaleCatalogFields> {
  const keeps = (field: keyof SaleCatalogFields, hasValue: boolean) =>
    isFromReading && hasValue && line[field] !== filled[field];
  return {
    ...(!keeps('description', line.description.trim() !== '') && { description: product.name }),
    ...(!keeps('unitPrice', line.unitPrice !== '') && { unitPrice: product.salePrice.toString() }),
    ...(!keeps('vatRate', line.vatRate !== '') && { vatRate: product.vatRate.toString() }),
  };
}
