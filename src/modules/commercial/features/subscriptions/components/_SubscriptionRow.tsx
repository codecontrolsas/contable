'use client';

import moment from 'moment';
import Link from 'next/link';
import { Pencil, RotateCcw, Trash2, XCircle } from 'lucide-react';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { formatCurrency } from '@/shared/utils/formatters';
import { subscriptionStatusLabels } from '@/shared/utils/mappers';
import type { ClientSubscription } from '../types';

export type SubscriptionAction = 'edit' | 'reactivate' | 'cancel' | 'delete';

interface Props {
  subscription: ClientSubscription;
  canUpdate: boolean;
  canDelete: boolean;
  canViewOpportunities: boolean;
  onAction: (action: SubscriptionAction) => void;
}

const OPPORTUNITIES_URL = '/dashboard/company/commercial/opportunities';

export function _SubscriptionRow({ subscription: s, canUpdate, canDelete, canViewOpportunities, onAction }: Props) {
  const closed = s.status !== 'ACTIVE';
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid="subscription-row">
      <div className="min-w-0 space-y-0.5">
        <p className="truncate text-sm font-medium">{s.name}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="tabular-nums">{formatCurrency(s.amount, s.currency)}</span>
          <span>Vence {moment(s.endDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}</span>
          <Badge variant={s.overdue ? 'destructive' : closed ? 'secondary' : 'outline'}>
            {s.overdue ? 'Vencido — en renovación' : subscriptionStatusLabels[s.status]}
          </Badge>
          {s.openRenewalId && canViewOpportunities && (
            <Link href={`${OPPORTUNITIES_URL}?open=${s.openRenewalId}`} className="font-medium text-primary hover:underline">
              Ver renovación
            </Link>
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canUpdate && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction('edit')}>
            <Pencil className="mr-1 h-4 w-4" />
            Editar
          </Button>
        )}
        {canUpdate && closed && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction('reactivate')}>
            <RotateCcw className="mr-1 h-4 w-4" />
            Reactivar
          </Button>
        )}
        {canDelete && !closed && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction('cancel')}>
            <XCircle className="mr-1 h-4 w-4" />
            Dar de baja
          </Button>
        )}
        {canDelete && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction('delete')}>
            <Trash2 className="mr-1 h-4 w-4" />
            Eliminar
          </Button>
        )}
      </div>
    </li>
  );
}
