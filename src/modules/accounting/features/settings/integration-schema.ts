import { z } from 'zod';

// "__clear__" es la opción "Sin asignar" de los selectores: se guarda como null.
// Después de elegirla, el Select vuelve a avisar un cambio con "" (queda sin valor):
// también es null, porque "" no es un id de cuenta y la base lo rechaza.
const accountField = z
  .string()
  .nullable()
  .transform((val) => (val === '__clear__' || val === '' ? null : val));

/** Cuentas de la sección "Integración Comercial" de la configuración contable. */
export const commercialIntegrationSchema = z.object({
  salesAccountId: accountField,
  purchasesAccountId: accountField,
  receivablesAccountId: accountField,
  payablesAccountId: accountField,
  vatDebitAccountId: accountField,
  vatCreditAccountId: accountField,
  defaultCashAccountId: accountField,
  defaultBankAccountId: accountField,
  expensesAccountId: accountField,
  resultAccountId: accountField,
  roundingDifferencesAccountId: accountField,
  withholdingIvaEmittedAccountId: accountField,
  withholdingGananciasEmittedAccountId: accountField,
  withholdingIibbEmittedAccountId: accountField,
  withholdingSussEmittedAccountId: accountField,
  withholdingIvaSufferedAccountId: accountField,
  withholdingGananciasSufferedAccountId: accountField,
  withholdingIibbSufferedAccountId: accountField,
  withholdingSussSufferedAccountId: accountField,
  // Percepciones: percibidas en ventas (pasivo) y sufridas en compras (activo)
  perceptionIvaCollectedAccountId: accountField,
  perceptionIibbCollectedAccountId: accountField,
  perceptionIvaSufferedAccountId: accountField,
  perceptionIibbSufferedAccountId: accountField,
  // Cuentas de Activos Fijos
  fixedAssetAccountId: accountField,
  accumulatedDepreciationAccountId: accountField,
  depreciationExpenseAccountId: accountField,
  assetDisposalGainLossAccountId: accountField,
});

export type CommercialIntegrationValues = z.infer<typeof commercialIntegrationSchema>;
export type IntegrationAccountField = keyof CommercialIntegrationValues;

const FIELDS = Object.keys(commercialIntegrationSchema.shape) as IntegrationAccountField[];

/**
 * Valores iniciales del formulario a partir de la configuración guardada.
 * Cada cuenta del esquema tiene un valor (null si no está configurada): un campo
 * sin valor inicial hace fallar la validación y el formulario no se guarda.
 */
export function integrationDefaults(
  settings: Readonly<Record<string, unknown>> | null
): CommercialIntegrationValues {
  const values = {} as CommercialIntegrationValues;
  for (const field of FIELDS) {
    const value = settings?.[field];
    values[field] = typeof value === 'string' ? value : null;
  }
  return values;
}
