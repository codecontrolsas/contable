import { z } from 'zod';

/** Monedas aceptadas para el valor de origen (enum Currency de Prisma) */
export const FIXED_ASSET_CURRENCIES = ['ARS', 'USD', 'EUR', 'GBP'] as const;

/** Motivos de baja (enum VehicleTerminationReason de Prisma) */
export const FIXED_ASSET_TERMINATION_REASONS = ['SALE', 'TOTAL_LOSS', 'RETURN', 'OTHER'] as const;

/**
 * Interpreta un importe escrito a mano: "1.234,56", "1234,56", "1.500" (miles) o "1234.56".
 * Devuelve NaN si no es un número.
 */
export function parseAmount(raw: string): number {
  const value = raw.trim().replace(/\s/g, '');
  if (value === '') return NaN;
  if (value.includes(',')) return Number(value.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(value)) return Number(value.replace(/\./g, ''));
  return Number(value);
}

/**
 * Esquema del formulario (todo string, como lo entregan los inputs).
 * El server action vuelve a validar con fixedAssetInputSchema.
 */
export const fixedAssetFormSchema = z.object({
  description: z.string().trim().min(2, 'La descripción debe tener al menos 2 caracteres').max(200),
  internNumber: z.string().trim().max(50),
  serie: z.string().trim().max(100),
  acquisitionDate: z.string(),
  price: z
    .string()
    .trim()
    .refine((v) => v === '' || parseAmount(v) >= 0, 'Ingresá un importe válido'),
  currency: z.enum(FIXED_ASSET_CURRENCIES),
  costCenterId: z.string(),
});

export type FixedAssetFormData = z.infer<typeof fixedAssetFormSchema>;

/** Datos que recibe el server action */
export const fixedAssetInputSchema = z.object({
  description: z.string().trim().min(2).max(200),
  internNumber: z.string().trim().max(50).nullable(),
  serie: z.string().trim().max(100).nullable(),
  acquisitionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
    .nullable(),
  price: z.number().min(0).nullable(),
  currency: z.enum(FIXED_ASSET_CURRENCIES),
  costCenterId: z.string().uuid().nullable(),
});

export type FixedAssetInput = z.infer<typeof fixedAssetInputSchema>;

/** Convierte los valores del formulario al input del server action */
export function formToFixedAssetInput(data: FixedAssetFormData): FixedAssetInput {
  const orNull = (v: string) => (v.trim() === '' ? null : v.trim());
  return {
    description: data.description.trim(),
    internNumber: orNull(data.internNumber),
    serie: orNull(data.serie),
    acquisitionDate: orNull(data.acquisitionDate),
    price: data.price.trim() === '' ? null : Math.round(parseAmount(data.price) * 100) / 100,
    currency: data.currency,
    costCenterId: orNull(data.costCenterId),
  };
}
