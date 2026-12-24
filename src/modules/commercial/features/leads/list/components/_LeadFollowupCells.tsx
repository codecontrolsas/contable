'use client';

import { AlertTriangle } from 'lucide-react';
import moment from 'moment';
import Link from 'next/link';

import { Badge } from '@/shared/components/ui/badge';
import { needsNextStep, todayKey } from '@/shared/lib/followup';
import { cn } from '@/shared/lib/utils';
import type { LeadListItem } from '../actions.server';

export function _LeadNameLink({ lead }: { lead: LeadListItem }) {
  return (
    <Link
      href={`/dashboard/company/commercial/leads/${lead.id}`}
      className="font-medium hover:underline"
    >
      {lead.name}
    </Link>
  );
}

export function _NextStepCell({ lead }: { lead: LeadListItem }) {
  if (!lead.nextStep) {
    return needsNextStep(lead.status, lead.nextStep) ? (
      <Badge variant="warning" className="gap-1">
        <AlertTriangle className="h-3 w-3" />
        Sin próximo paso
      </Badge>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  }
  const overdue = lead.nextStep.dueDate < todayKey();
  return (
    <div className={cn('max-w-[220px] text-sm', overdue && 'text-destructive')}>
      <p className="truncate">{lead.nextStep.description}</p>
      <p className={cn('text-xs', overdue ? 'font-medium' : 'text-muted-foreground')}>
        {moment.utc(lead.nextStep.dueDate).format('DD/MM')}
        {overdue && ' · vencido'}
      </p>
    </div>
  );
}

export function _LastContactCell({ lead }: { lead: LeadListItem }) {
  return lead.lastContactAt ? <>{moment(lead.lastContactAt).format('DD/MM/YYYY')}</> : <>—</>;
}
