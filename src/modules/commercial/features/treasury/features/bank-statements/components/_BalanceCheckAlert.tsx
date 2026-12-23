import { CircleAlert, CircleCheck } from 'lucide-react';
import moment from 'moment';

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { formatCurrency } from '@/shared/utils/formatters';

import type { BalanceCheck } from '../lib/balance';
import type { MergedStatementRow } from '../lib/types';

interface Props {
  balance: BalanceCheck;
  rows: MergedStatementRow[];
  accountMismatch: boolean;
}

/** Control de saldos del resumen y aviso de cuenta distinta. */
export function _BalanceCheckAlert({ balance, rows, accountMismatch }: Props) {
  const breakRow = balance.firstBreakIndex === null ? null : rows[balance.firstBreakIndex];
  return (
    <div className="space-y-3">
      {accountMismatch && (
        <Alert variant="destructive">
          <CircleAlert className="h-4 w-4" />
          <AlertTitle>La cuenta del resumen no coincide</AlertTitle>
          <AlertDescription>
            El número o el CBU que figura en el resumen es distinto al de esta cuenta bancaria. Verificá que sea el
            archivo correcto antes de aplicar.
          </AlertDescription>
        </Alert>
      )}
      {balance.status === 'OK' && (
        <Alert>
          <CircleCheck className="h-4 w-4 text-green-600" />
          <AlertTitle>Saldo inicial + movimientos = saldo final ✓</AlertTitle>
        </Alert>
      )}
      {balance.status === 'INCOMPLETE' && (
        <Alert>
          <CircleAlert className="h-4 w-4" />
          <AlertTitle>No se pudo controlar el saldo</AlertTitle>
          <AlertDescription>
            Falta el saldo inicial o el final, o algún importe no se pudo leer. Revisá los renglones antes de aplicar.
          </AlertDescription>
        </Alert>
      )}
      {balance.status === 'MISMATCH' && (
        <Alert variant="destructive">
          <CircleAlert className="h-4 w-4" />
          <AlertTitle>El saldo no cierra: diferencia de {formatCurrency(balance.difference)}</AlertTitle>
          <AlertDescription>
            {breakRow
              ? `El saldo deja de coincidir en el renglón del ${breakRow.date ? moment(breakRow.date).format('DD/MM/YYYY') : 'sin fecha'}: ${breakRow.description}.`
              : 'La suma de los movimientos no llega al saldo final del resumen.'}{' '}
            Puede ser un renglón mal leído o faltante.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
