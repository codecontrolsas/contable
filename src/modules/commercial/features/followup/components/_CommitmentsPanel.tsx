'use client';

import moment from 'moment';
import { Check, MoreHorizontal, Plus } from 'lucide-react';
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
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { classifyDue, todayKey } from '@/shared/lib/followup';
import { cn } from '@/shared/lib/utils';
import { crmCommitmentPartyLabels } from '@/shared/utils/mappers';
import type { CrmCommitmentParty } from '@/generated/prisma/enums';
import { cancelCommitment, completeCommitment, postponeCommitment } from '../commitment-actions.server';
import type { CommitmentItem } from '../types';
import { completedMessage } from './completed-message';
import { _PostponeMenu } from './_PostponeMenu';
import { useFollowupAction } from './useFollowupAction';

const dueClass = { overdue: 'font-medium text-red-600', today: 'font-medium text-amber-600' } as const;

interface Props {
  commitments: CommitmentItem[];
  onCreate: (party: CrmCommitmentParty) => void;
  onEdit: (commitment: CommitmentItem) => void;
}

export function _CommitmentsPanel({ commitments, onCreate, onEdit }: Props) {
  const run = useFollowupAction();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission('commercial.followup', 'create');
  const canUpdate = hasPermission('commercial.followup', 'update');
  const [cancelling, setCancelling] = useState<CommitmentItem | null>(null);
  const today = todayKey();
  const pending = commitments.filter((c) => c.status === 'PENDING');
  const done = commitments.filter((c) => c.status === 'DONE');

  const renderRow = (c: CommitmentItem) => {
    const bucket = c.status === 'PENDING' ? classifyDue(c.dueDate, today) : 'later';
    return (
      <li key={c.id} className="flex items-start gap-2 py-2">
        {c.status === 'PENDING' ? (
          <Button
            variant="outline"
            size="icon"
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-label="Completar compromiso"
            disabled={!canUpdate}
            onClick={() => run(() => completeCommitment(c.id), completedMessage)}
          />
        ) : (
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-green-600" aria-label="Cumplido" />
        )}
        <div className="min-w-0 flex-1">
          <p className={cn('text-sm', c.status === 'DONE' && 'text-muted-foreground line-through')}>{c.description}</p>
          {c.sequenceTag && (
            <Badge variant="outline" className="mt-0.5 px-1.5 py-0 text-[10px]" data-testid="sequence-tag">
              {c.sequenceTag}
            </Badge>
          )}
          <p className="text-xs text-muted-foreground">
            <span className={cn(bucket in dueClass && dueClass[bucket as keyof typeof dueClass])}>
              {moment(c.dueDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}
              {bucket === 'overdue' && ' · vencido'}
              {bucket === 'today' && ' · hoy'}
            </span>
            {c.contact && ` · ${c.contact.name}`}
          </p>
        </div>
        {canUpdate && c.status === 'PENDING' && (
          <div className="flex shrink-0 items-center">
            <_PostponeMenu
              dueDate={c.dueDate}
              onPostpone={(date) => run(() => postponeCommitment(c.id, date), 'Compromiso pospuesto')}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Acciones del compromiso">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onEdit(c)}>Editar</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setCancelling(c)}>Cancelar compromiso</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </li>
    );
  };

  const renderGroup = (party: CrmCommitmentParty) => {
    const items = pending.filter((c) => c.party === party);
    return (
      <div key={party}>
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-medium uppercase text-muted-foreground">{crmCommitmentPartyLabels[party]}</h4>
          {canCreate && (
            <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Agregar compromiso" onClick={() => onCreate(party)}>
              <Plus className="h-4 w-4" />
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="py-1 text-sm text-muted-foreground">Sin compromisos pendientes.</p>
        ) : (
          <ul className="divide-y">{items.map(renderRow)}</ul>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">Compromisos pendientes</h3>
      {(['US', 'THEM'] as const).map(renderGroup)}
      {done.length > 0 && (
        <div>
          <h4 className="text-xs font-medium uppercase text-muted-foreground">Cumplidos (últimos 30 días)</h4>
          <ul className="divide-y">{done.map(renderRow)}</ul>
        </div>
      )}
      <AlertDialog open={!!cancelling} onOpenChange={(open) => !open && setCancelling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cancelar el compromiso?</AlertDialogTitle>
            <AlertDialogDescription>&quot;{cancelling?.description}&quot; dejará de figurar como pendiente.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = cancelling;
                setCancelling(null);
                if (target) void run(() => cancelCommitment(target.id), 'Compromiso cancelado');
              }}
            >
              Cancelar compromiso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
