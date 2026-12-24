'use client';

import moment from 'moment';
import Link from 'next/link';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { classifyDue, todayKey } from '@/shared/lib/followup';
import type { OpportunityCard } from '@/shared/lib/followup/opportunities.server';
import type { CommitmentRow, EmailRow, FollowupTargetRef, LeadRow, QuoteRow, SubscriptionDueRow } from '@/shared/lib/followup/queries.server';
import { cn } from '@/shared/lib/utils';
import { formatCurrency } from '@/shared/utils/formatters';
import { leadStatusLabels, opportunityStageLabels } from '@/shared/utils/mappers';
import { completeCommitment, postponeCommitment } from '../../commitment-actions.server';
import { _EmailCard } from '../../components/_EmailCard';
import { completedMessage } from '../../components/completed-message';
import { _PostponeMenu } from '../../components/_PostponeMenu';
import { useFollowupAction } from '../../components/useFollowupAction';
import type { EmailItem } from '../../types';

const BASE = '/dashboard/company/commercial';

const targetHref = (t: FollowupTargetRef) =>
  t.kind === 'lead' ? `${BASE}/leads/${t.id}` : `${BASE}/clients/${t.id}?tab=followup`;

function TargetLink({ target }: { target: FollowupTargetRef }) {
  return (
    <Link href={targetHref(target)} className="text-xs font-medium text-primary hover:underline">
      {target.name}
      <span className="ml-1 font-normal text-muted-foreground">({target.kind === 'lead' ? 'lead' : 'cliente'})</span>
    </Link>
  );
}

export function _CommitmentRow({ row }: { row: CommitmentRow }) {
  const run = useFollowupAction();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission('commercial.followup', 'update');
  const bucket = classifyDue(row.dueDate, todayKey());
  return (
    <li className="flex items-start gap-2 py-2">
      <Button
        variant="outline"
        size="icon"
        className="mt-0.5 h-5 w-5 shrink-0"
        aria-label="Completar compromiso"
        disabled={!canUpdate}
        onClick={() => run(() => completeCommitment(row.id), completedMessage)}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm">{row.description}</p>
        {row.sequenceTag && (
          <Badge variant="outline" className="mt-0.5 px-1.5 py-0 text-[10px]" data-testid="sequence-tag">
            {row.sequenceTag}
          </Badge>
        )}
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <TargetLink target={row.target} />
          <span className={cn(bucket === 'overdue' && 'font-medium text-red-600', bucket === 'today' && 'font-medium text-amber-600')}>
            {moment(row.dueDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}
            {bucket === 'overdue' && ' · vencido'}
            {bucket === 'today' && ' · hoy'}
          </span>
        </p>
      </div>
      {canUpdate && (
        <_PostponeMenu dueDate={row.dueDate} onPostpone={(date) => run(() => postponeCommitment(row.id, date), 'Compromiso pospuesto')} />
      )}
    </li>
  );
}

export function _EmailRow({ row }: { row: EmailRow }) {
  const email: EmailItem = {
    id: row.id, toEmail: row.toEmail, subject: row.subject, body: row.body, status: row.status, sendOn: row.sendOn,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null, repliedAt: null, replySummary: null,
    // La tarjeta compacta no usa contacto, presupuesto ni oportunidad: la fila del resumen no los trae
    contactId: null, contact: null, quoteId: null, opportunityId: null, createdAt: '',
  };
  return (
    <li className="space-y-1 py-2">
      <TargetLink target={row.target} />
      <ul>
        <_EmailCard email={email} compact />
      </ul>
    </li>
  );
}

export function _LeadRow({ row }: { row: LeadRow }) {
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <Link href={`${BASE}/leads/${row.id}`} className="text-sm font-medium text-primary hover:underline">
          {row.name}
        </Link>
        <p className="text-xs text-muted-foreground">
          {row.lastContactAt ? `Último contacto: ${moment(row.lastContactAt).format('DD/MM/YYYY')}` : 'Sin contactos registrados'}
        </p>
      </div>
      <Badge variant="outline">{leadStatusLabels[row.status]}</Badge>
    </li>
  );
}

export function _StalledOpportunityRow({ row }: { row: OpportunityCard }) {
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0 space-y-0.5">
        <Link href={`${BASE}/opportunities?open=${row.id}`} className="text-sm font-medium text-primary hover:underline">
          {row.name}
        </Link>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <TargetLink target={row.target} />
          <span className="font-medium text-amber-600 dark:text-amber-500">{row.stalled?.label}</span>
        </p>
      </div>
      <Badge variant="outline" className="shrink-0">{opportunityStageLabels[row.stage]}</Badge>
    </li>
  );
}

export function _QuoteRow({ row, kind }: { row: QuoteRow; kind: 'noReply' | 'expiring' }) {
  const date = kind === 'noReply' ? row.sentOn : row.expirationDate;
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0 space-y-0.5">
        <Link href={`${BASE}/quotes/${row.id}`} className="text-sm font-medium text-primary hover:underline">
          Presupuesto {row.number}
        </Link>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <TargetLink target={row.target} />
          {date && (
            <span className={cn(kind === 'expiring' && 'font-medium text-amber-600 dark:text-amber-500')}>
              {kind === 'noReply' ? 'Enviado el' : 'Vence el'} {moment(date, 'YYYY-MM-DD').format('DD/MM/YYYY')}
            </span>
          )}
        </p>
      </div>
      <span className="shrink-0 text-sm tabular-nums">{formatCurrency(row.total, row.currency)}</span>
    </li>
  );
}

export function _SubscriptionDueRow({ row }: { row: SubscriptionDueRow }) {
  const { hasPermission } = usePermissions();
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0 space-y-0.5">
        <p className="truncate text-sm font-medium">{row.name}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <Link
            href={`${BASE}/clients/${row.client.id}?tab=subscriptions`}
            className="text-xs font-medium text-primary hover:underline"
          >
            {row.client.name}
            <span className="ml-1 font-normal text-muted-foreground">(cliente)</span>
          </Link>
          <span className={cn(row.overdue && 'font-medium text-red-600')}>
            {row.overdue ? 'Vencido el' : 'Vence el'} {moment(row.endDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}
          </span>
          {row.overdue && <span className="font-medium text-amber-600 dark:text-amber-500">Vencido — en renovación</span>}
        </p>
      </div>
      {row.renewalOpportunityId && hasPermission('commercial.opportunities', 'view') && (
        <Link
          href={`${BASE}/opportunities?open=${row.renewalOpportunityId}`}
          className="shrink-0 text-xs font-medium text-primary hover:underline"
        >
          Ver renovación
        </Link>
      )}
    </li>
  );
}
