import type { CustomerTaxCondition } from '@/generated/prisma/enums';

export interface ClientFormCurrent {
  name?: string;
  address?: string;
  taxCondition?: CustomerTaxCondition;
}

export interface PadronData {
  legalName: string;
  taxCondition: CustomerTaxCondition;
  address?: string;
  city?: string;
  province?: string;
  zipCode?: string;
}

/** Resultado de la consulta al padrón (sin permisos: los validan las server actions). */
export interface PadronLookupResult {
  found: boolean;
  data?: PadronData;
  errorMessage?: string;
}

export interface PadronPatch {
  name?: string;
  address?: string;
  taxCondition?: CustomerTaxCondition;
}

/** Domicilio en una línea: el formulario de clientes no tiene campos de localidad ni provincia. */
export function buildPadronAddress(data: PadronData): string | undefined {
  const street = data.address?.trim();
  if (!street) return undefined;
  const place = [data.zipCode ? `CP ${data.zipCode}` : undefined, data.city, data.province]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');
  return place ? `${street}, ${place}` : street;
}

/**
 * Qué campos completar con los datos del padrón sin pisar lo que el usuario ya escribió:
 * solo los vacíos. La condición de IVA se considera "sin elegir" mientras sea el valor
 * por defecto del formulario (CONSUMIDOR_FINAL).
 */
export function buildPadronPatch(current: ClientFormCurrent, data: PadronData): PadronPatch {
  const patch: PadronPatch = {};
  if (!current.name?.trim() && data.legalName) patch.name = data.legalName;
  const address = buildPadronAddress(data);
  if (!current.address?.trim() && address) patch.address = address;
  // CONSUMIDOR_FINAL es el valor por defecto del formulario: se lo trata como "sin elegir"
  if ((!current.taxCondition || current.taxCondition === 'CONSUMIDOR_FINAL') && data.taxCondition !== 'CONSUMIDOR_FINAL') {
    patch.taxCondition = data.taxCondition;
  }
  return patch;
}
