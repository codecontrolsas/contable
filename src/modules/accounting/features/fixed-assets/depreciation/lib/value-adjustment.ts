/**
 * Efecto de los ajustes de valor y de la baja sobre un bien de uso.
 * El registro del bien tiene que moverse igual que sus cuentas contables; siempre se cumple
 * valor de origen − amortización acumulada = valor libro.
 */

const roundMoney = (value: number) => Math.round(value * 100) / 100;

export interface AssetValues {
  grossValue: number;
  totalDepreciated: number;
  currentBookValue: number;
}

export interface DisposalAccounts {
  fixedAsset: string;
  accumulatedDepreciation: string;
  gainLoss: string;
}

interface DisposalLine {
  accountId: string;
  debit: number;
  credit: number;
  description: string;
}

/**
 * Revaluación: aumenta el valor de origen (debe de Bienes de Uso).
 * Deterioro: aumenta la amortización acumulada (haber de Amortización Acumulada).
 */
export function applyValueAdjustment(asset: AssetValues, newValue: number): AssetValues {
  const difference = newValue - asset.currentBookValue;
  return {
    grossValue: roundMoney(asset.grossValue + Math.max(difference, 0)),
    totalDepreciated: roundMoney(asset.totalDepreciated + Math.max(-difference, 0)),
    currentBookValue: roundMoney(newValue),
  };
}

/** Líneas del asiento de baja: cancela el bien y su amortización; el valor libro va a resultado */
export function buildDisposalLines(
  asset: AssetValues,
  accounts: DisposalAccounts,
  text: { label: string; result: string }
): DisposalLine[] {
  const lines: DisposalLine[] = [
    {
      accountId: accounts.accumulatedDepreciation,
      debit: asset.totalDepreciated,
      credit: 0,
      description: `Baja dep. acumulada - Bien ${text.label}`,
    },
    {
      accountId: accounts.fixedAsset,
      debit: 0,
      credit: asset.grossValue,
      description: `Baja bien de uso - ${text.label}`,
    },
    {
      accountId: accounts.gainLoss,
      debit: asset.currentBookValue,
      credit: 0,
      description: `${text.result} - Bien ${text.label}`,
    },
  ];

  return lines.filter((line) => line.debit > 0 || line.credit > 0);
}
