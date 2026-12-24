'use client';

import moment from 'moment';
import Link from 'next/link';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { classifyDue, todayKey } from '@/shared/lib/followup';
import type { CommitmentRow, EmailRow, FollowupTargetRef, LeadRow } from '@/shared/lib/followup/queries.server';
import { cn } from '@/shared/lib/utils';
import { leadStatusLabels } from '@/shared/utils/mappers';
import { completeCommitment, postponeCommitment } from '../../commitment-actions.server';
import { _EmailCard } from '../../components/_EmailCard';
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
        onClick={() => run(() => completeCommitment(row.id), 'Compromiso cumplido')}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm">{row.description}</p>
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
