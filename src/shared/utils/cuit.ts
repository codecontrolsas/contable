const CUIT_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** CUIT en 11 dígitos, sin guiones; `null` si no tiene 11 dígitos o el dígito verificador no coincide. */
export function normalizeCuit(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (!/^[1-9]\d{10}$/.test(digits)) return null;
  const sum = CUIT_WEIGHTS.reduce((acc, weight, i) => acc + weight * Number(digits[i]), 0);
  const checkDigit = (11 - (sum % 11)) % 11; // 10 no existe como dígito: nunca coincide
  return checkDigit === Number(digits[10]) ? digits : null;
}
