'use client';

import Link from 'next/link';
import { Badge } from '@/shared/components/ui/badge';
import { CardTitle } from '@/shared/components/ui/card';
import { ClipboardList } from 'lucide-react';
import moment from 'moment';
import type { FollowupSummary } from '../followup-summary';
import { _CollapsibleCard } from './_CollapsibleCard';

interface FollowupWidgetProps {
  data: FollowupSummary;
  defaultOpen?: boolean;
}

const FOLLOWUP_URL = '/dashboard/company/commercial/followup';

function Counter({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="rounded-md border p-3 text-center">
      <div className={`text-2xl font-bold ${value > 0 ? (className ?? '') : ''}`}>{value}</div>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export function _FollowupWidget({ data, defaultOpen }: FollowupWidgetProps) {
  return (
    <_CollapsibleCard
      header={
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-base">Seguimiento Comercial</CardTitle>
        </div>
      }
      defaultOpen={defaultOpen}
    >
      <div className="space-y-4">
        <div className={`grid grid-cols-2 gap-2 ${data.stalled === null ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}>
          <Counter label="Vencidos" value={data.overdue} className="text-red-600" />
          <Counter label="Para hoy" value={data.today} className="text-orange-600" />
          <Counter label="Correos por enviar" value={data.emailsToSend} className="text-blue-600" />
          {data.stalled !== null && <Counter label="Trabadas" value={data.stalled} className="text-amber-600" />}
        </div>

        {data.top.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Sin compromisos para hoy</p>
        ) : (
          <ul className="space-y-2">
            {data.top.map((c, index) => (
              <li key={c.id}>
                <Link
                  href={
                    c.target.kind === 'lead'
                      ? `/dashboard/company/commercial/leads/${c.target.id}`
                      : `/dashboard/company/commercial/clients/${c.target.id}?tab=followup`
                  }
                  className="flex items-center justify-between gap-2 rounded-md p-1 hover:bg-muted"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.description}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.target.name}</p>
                  </div>
                  <Badge
                    variant={index < data.overdue ? 'destructive' : 'outline'}
                    className="shrink-0 text-[10px]"
                  >
                    {index < data.overdue ? 'Vencido' : 'Hoy'} · {moment(c.dueDate, 'YYYY-MM-DD').format('DD/MM')}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <Link href={FOLLOWUP_URL} className="block text-right text-sm font-medium text-primary hover:underline">
          Ver todo
        </Link>
      </div>
    </_CollapsibleCard>
  );
}
