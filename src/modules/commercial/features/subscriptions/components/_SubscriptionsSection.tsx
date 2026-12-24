'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { useFollowupAction } from '@/modules/commercial/features/followup/components/useFollowupAction';
import { cancelSubscription, createSubscription, deleteSubscription, reactivateSubscription, updateSubscription } from '../actions.server';
import type { ClientSubscription } from '../types';
import type { SubscriptionInput } from '../validators';
import { _ReactivateDialog } from './_ReactivateDialog';
import { _SubscriptionFormDialog } from './_SubscriptionFormDialog';
import { _SubscriptionRow, type SubscriptionAction } from './_SubscriptionRow';

interface Props {
  contractorId: string;
  subscriptions: ClientSubscription[];
}

type Active = { kind: 'create' } | { kind: SubscriptionAction; subscription: ClientSubscription } | null;

/** Abonos del cliente: alta, edición, reactivación, baja y eliminación según permisos. */
export function _SubscriptionsSection({ contractorId, subscriptions }: Props) {
  const run = useFollowupAction();
  const { hasPermission } = usePermissions();
  const [active, setActive] = useState<Active>(null);
  const close = () => setActive(null);
  const canCreate = hasPermission('commercial.subscriptions', 'create');
  const canUpdate = hasPermission('commercial.subscriptions', 'update');
  const canDelete = hasPermission('commercial.subscriptions', 'delete');
  const canViewOpportunities = hasPermission('commercial.opportunities', 'view');
  const subscription = active && active.kind !== 'create' ? active.subscription : null;

  const asInput = (s: ClientSubscription): { id: string } & SubscriptionInput => ({
    id: s.id, name: s.name, amount: s.amount, currency: s.currency, startDate: s.startDate, endDate: s.endDate,
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="text-base">Abonos</CardTitle>
        {canCreate && (
          <Button type="button" size="sm" onClick={() => setActive({ kind: 'create' })}>
            <Plus className="mr-1 h-4 w-4" />
            Nuevo abono
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {subscriptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este cliente no tiene abonos.</p>
        ) : (
          <ul className="divide-y">
            {subscriptions.map((s) => (
              <_SubscriptionRow
                key={s.id}
                subscription={s}
                canUpdate={canUpdate}
                canDelete={canDelete}
                canViewOpportunities={canViewOpportunities}
                onAction={(kind) => setActive({ kind, subscription: s })}
              />
            ))}
          </ul>
        )}
      </CardContent>

      {active?.kind === 'create' && (
        <_SubscriptionFormDialog
          onSubmit={(values) => run(() => createSubscription(contractorId, values), 'Abono creado')}
          onClose={close}
        />
      )}
      {subscription && active?.kind === 'edit' && (
        <_SubscriptionFormDialog
          subscription={asInput(subscription)}
          onSubmit={(values) => run(() => updateSubscription(subscription.id, values), 'Abono actualizado')}
          onClose={close}
        />
      )}
      {subscription && active?.kind === 'reactivate' && (
        <_ReactivateDialog
          name={subscription.name}
          endDate={subscription.endDate}
          onSubmit={(endDate) => run(() => reactivateSubscription(subscription.id, endDate), 'Abono reactivado')}
          onClose={close}
        />
      )}
      <AlertDialog open={active?.kind === 'cancel'} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Dar de baja el abono?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{subscription?.name}&quot; deja de renovarse y se detienen sus secuencias. Queda en el historial y se puede reactivar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => subscription && run(() => cancelSubscription(subscription.id), 'Abono dado de baja')}>
              Dar de baja
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={active?.kind === 'delete'} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el abono?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{subscription?.name}&quot; se va a borrar. Si ya tuvo renovaciones no se puede eliminar: en ese caso, dalo de baja.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => subscription && run(() => deleteSubscription(subscription.id), 'Abono eliminado')}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
