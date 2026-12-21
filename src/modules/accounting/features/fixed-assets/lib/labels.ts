import type { Currency } from '@/generated/prisma/enums';
import { currencySymbols } from '@/shared/utils/mappers';

export interface FixedAssetLabelSource {
  id: string;
  description?: string | null;
  internNumber?: string | null;
  domain?: string | null;
}

/**
 * Nombre legible de un bien de uso: descripción, número interno o dominio
 * (los bienes cargados desde Equipos pueden no tener descripción).
 */
export function getFixedAssetLabel(asset: FixedAssetLabelSource): string {
  return asset.description || asset.internNumber || asset.domain || asset.id.slice(0, 8);
}

/** Importe con símbolo de moneda y formato es-AR ("-" si no hay valor) */
export function formatAssetAmount(value: number | null, currency?: Currency | null) {
  if (value === null) return '-';
  const symbol = currency ? currencySymbols[currency] : '$';
  return `${symbol} ${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
