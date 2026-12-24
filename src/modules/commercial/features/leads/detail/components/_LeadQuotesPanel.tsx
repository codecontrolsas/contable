'use client';

import { FileText } from 'lucide-react';
import Link from 'next/link';
import moment from 'moment';

import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { formatCurrency } from '@/shared/utils/formatters';
import { QuoteStatusBadge } from '@/modules/commercial/features/quotes/shared/QuoteStatusBadge';
import type { LeadQuote } from '../actions.server';

interface Props {
  quotes: LeadQuote[];
}

const QUOTES_PATH = '/dashboard/company/commercial/quotes';

export function _LeadQuotesPanel({ quotes }: Props) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileText className="h-4 w-4" />
          Presupuestos ({quotes.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {quotes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este lead no tiene presupuestos.</p>
        ) : (
          <ul className="divide-y">
            {quotes.map((quote) => (
              <li key={quote.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="space-y-1">
                  <Link href={`${QUOTES_PATH}/${quote.id}`} className="font-mono text-xs hover:underline">
                    {quote.number}
                  </Link>
                  <p className="text-xs text-muted-foreground">{moment(quote.issueDate).format('DD/MM/YYYY')}</p>
                </div>
                <div className="flex items-center gap-2">
                  <QuoteStatusBadge status={quote.status} />
                  <span className="whitespace-nowrap font-mono">{formatCurrency(quote.total, quote.currency)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
