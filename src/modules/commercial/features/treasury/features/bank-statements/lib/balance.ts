const TOLERANCE_CENTS = 1;
const toCents = (value: number) => Math.round(value * 100);

export interface BalanceCheck {
  status: 'OK' | 'MISMATCH' | 'INCOMPLETE';
  difference: number | null;
  firstBreakIndex: number | null;
}

/** Control de saldos: inicial + importes contra el final impreso y contra el saldo de cada renglón. */
export function checkStatementBalance(input: {
  openingBalance: number | null;
  closingBalance: number | null;
  rows: { amount: number | null; balance: number | null }[];
}): BalanceCheck {
  const { openingBalance, closingBalance, rows } = input;
  if (openingBalance === null || closingBalance === null || rows.some((r) => r.amount === null)) {
    return { status: 'INCOMPLETE', difference: null, firstBreakIndex: null };
  }

  let running = toCents(openingBalance);
  let firstBreakIndex: number | null = null;
  rows.forEach((r, index) => {
    running += toCents(r.amount as number);
    if (firstBreakIndex === null && r.balance !== null && Math.abs(toCents(r.balance) - running) > TOLERANCE_CENTS) {
      firstBreakIndex = index;
    }
  });

  const differenceCents = toCents(closingBalance) - running;
  const difference = differenceCents / 100;
  const ok = Math.abs(differenceCents) <= TOLERANCE_CENTS;
  return {
    status: ok && firstBreakIndex === null ? 'OK' : 'MISMATCH',
    difference: ok ? 0 : difference,
    firstBreakIndex,
  };
}
