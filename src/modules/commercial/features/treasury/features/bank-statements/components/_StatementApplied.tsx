'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import moment from 'moment';

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { formatCurrency } from '@/shared/utils/formatters';

import { _GenerateDocumentFromMovement } from '../../bank-accounts/detail/components/_GenerateDocumentFromMovement';
import type { AppliedStatement, PendingStatementMovement } from '../apply.server';

interface Props {
  bankAccountId: string;
  result: AppliedStatement;
}

/** Lo que se hizo con el resumen y los movimientos que quedaron para generar su orden de pago o recibo. */
export function _StatementApplied({ bankAccountId, result }: Props) {
  const { hasPermission } = usePermissions();
  const [selected, setSelected] = useState<PendingStatementMovement | null>(null);
  const difference = result.statementBalance === null ? null : result.systemBalance - result.statementBalance;

  const canGenerate = (kind: PendingStatementMovement['kind']) =>
    hasPermission(kind === 'PAYMENT_ORDER' ? 'commercial.treasury.payment-orders' : 'commercial.treasury.receipts', 'create');

  return (
    <div className="space-y-4">
      <Alert>
        <CircleCheck className="h-4 w-4 text-green-600" />
        <AlertTitle>Resumen aplicado</AlertTitle>
        <AlertDescription>
          Se conciliaron {result.reconciled} movimientos y se crearon {result.created} nuevos.
        </AlertDescription>
      </Alert>

      {result.withoutEntry > 0 && (
        <Alert>
          <AlertTitle>
            {result.withoutEntry} {result.withoutEntry === 1 ? 'movimiento creado' : 'movimientos creados'} sin asiento
          </AlertTitle>
          <AlertDescription>Se pueden asignar a una cuenta contable más tarde, desde los movimientos de la cuenta.</AlertDescription>
        </Alert>
      )}

      <Card className="p-4 text-sm">
        Saldo del sistema {formatCurrency(result.systemBalance)} · saldo del resumen{' '}
        {formatCurrency(result.statementBalance)} · diferencia {formatCurrency(difference)}
      </Card>

      {result.pending.length > 0 && (
        <Card className="gap-3 p-4">
          <h3 className="font-semibold">Pendientes de documento ({result.pending.length})</h3>
          <ul className="divide-y">
            {result.pending.map((movement) => (
              <li key={movement.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="break-words font-medium">{movement.description}</p>
                  <p className="text-sm text-muted-foreground">
                    {moment(movement.date).format('DD/MM/YYYY')} · {formatCurrency(movement.amount)}
                  </p>
                </div>
                {canGenerate(movement.kind) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setSelected(movement)}>
                    {movement.kind === 'PAYMENT_ORDER' ? 'Generar orden de pago' : 'Generar recibo'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {selected && (
        <_GenerateDocumentFromMovement
          kind={selected.kind}
          prefill={selected.prefill}
          open
          onOpenChange={(open) => !open && setSelected(null)}
        />
      )}

      <Button asChild variant="outline">
        <Link href={`/dashboard/commercial/treasury/bank-accounts/${bankAccountId}`}>Volver a la cuenta</Link>
      </Button>
    </div>
  );
}
