'use client';

import moment from 'moment';
import Link from 'next/link';
import { Plus, Unlink } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { formatCurrency } from '@/shared/utils/formatters';
import { QUOTE_STATUS_LABELS } from '@/modules/commercial/features/quotes/shared/validators';
import { linkQuoteToOpportunity, unlinkQuoteFromOpportunity } from '../actions.server';
import { OPPORTUNITY_BOARD_QUERY_KEY, OPPORTUNITY_DETAIL_QUERY_KEY } from '../board/query-keys';
import type { OpportunityQuote } from '../types';
import { _LinkQuoteDialog } from './_LinkQuoteDialog';

interface Props {
  opportunityId: string;
  quotes: OpportunityQuote[];
  linkableQuotes: OpportunityQuote[];
  /** commercial.opportunities update: vincular y desvincular. */
  canLink: boolean;
}

/** Presupuestos vinculados a la oportunidad, con "Vincular presupuesto" de los de la empresa sin oportunidad. */
export function _OpportunityQuotes({ opportunityId, quotes, linkableQuotes, canLink }: Props) {
  const queryClient = useQueryClient();
  const [linking, setLinking] = useState(false);
  const [saving, setSaving] = useState(false);

  const run = async (action: () => ReturnType<typeof linkQuoteToOpportunity>, success: string) => {
    setSaving(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(success);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_BOARD_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_DETAIL_QUERY_KEY }),
      ]);
      return true;
    } catch {
      toast.error('No se pudo actualizar el presupuesto');
      return false;
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Presupuestos</h3>
        {canLink && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setLinking(true)}>
            <Plus className="mr-1 h-4 w-4" />
            Vincular presupuesto
          </Button>
        )}
      </div>
      {quotes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay presupuestos vinculados.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {quotes.map((q) => (
            <li key={q.id} className="flex items-center gap-2 p-2 text-sm">
              <div className="min-w-0 flex-1">
                <Link href={`/dashboard/company/commercial/quotes/${q.id}`} className="font-medium hover:underline">
                  {q.number}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {moment(q.issueDate, 'YYYY-MM-DD').format('DD/MM/YYYY')} · {formatCurrency(q.total, q.currency)}
                </p>
              </div>
              <Badge variant="outline">{QUOTE_STATUS_LABELS[q.status] ?? q.status}</Badge>
              {canLink && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`Desvincular ${q.number}`}
                  disabled={saving}
                  onClick={() => run(() => unlinkQuoteFromOpportunity(q.id), 'Presupuesto desvinculado')}
                >
                  <Unlink className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {linking && (
        <_LinkQuoteDialog
          quotes={linkableQuotes}
          saving={saving}
          onClose={() => setLinking(false)}
          onLink={async (quoteId) => {
            if (await run(() => linkQuoteToOpportunity(opportunityId, quoteId), 'Presupuesto vinculado')) setLinking(false);
          }}
        />
      )}
    </section>
  );
}
