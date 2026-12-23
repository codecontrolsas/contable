import { normalizeCuit } from '@/shared/utils/cuit';

export const INVALID_CUIT_MESSAGE = 'CUIT inválido: tiene que tener 11 dígitos y el dígito verificador correcto';

/** `value: null` = sin identificación fiscal (campo vacío: al editar, borra la que había). */
export type CompanyTaxIdResult = { ok: true; value: string | null } | { ok: false; error: string };

function isArgentina(country: string | null | undefined): boolean {
  const normalized = (country ?? '').trim().toLowerCase();
  return !normalized || normalized === 'ar' || normalized.includes('argentina');
}

/**
 * Identificación fiscal de la empresa. En Argentina (o sin país) tiene que ser un CUIT válido y se
 * guarda como XX-XXXXXXXX-X; en otro país se guarda tal cual. Vacío es válido.
 */
export function normalizeCompanyTaxId(
  taxId: string | null | undefined,
  country: string | null | undefined
): CompanyTaxIdResult {
  const trimmed = (taxId ?? '').trim();
  if (!trimmed) return { ok: true, value: null };
  if (!isArgentina(country)) return { ok: true, value: trimmed };

  const cuit = normalizeCuit(trimmed);
  if (!cuit) return { ok: false, error: INVALID_CUIT_MESSAGE };
  return { ok: true, value: `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}` };
}
