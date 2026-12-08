'use client';

import Link from 'next/link';
import moment from 'moment';
import { toast } from 'sonner';
import { ExternalLink, FileText, Paperclip, Plus } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { logger } from '@/shared/lib/logger';
import { formatCurrency } from '@/shared/utils/formatters';
import { openInNewTab } from '@/shared/utils/open-in-new-tab';
import { QuoteStatusBadge } from '@/modules/commercial/features/quotes/shared/QuoteStatusBadge';
import { getQuoteAttachmentUrl } from '@/modules/commercial/features/quotes/detail/attachment-actions.server';
import type { ClientQuote } from '../actions.server';

interface Props {
  clientId: string;
  quotes: ClientQuote[];
}

const QUOTES_PATH = '/dashboard/company/commercial/quotes';

async function openLastPdf(attachmentId: string) {
  try {
    const error = await openInNewTab(() => getQuoteAttachmentUrl(attachmentId));
    if (error) toast.error(error);
  } catch (error) {
    logger.error('Error al abrir PDF de presupuesto', { data: { error } });
    toast.error('No se pudo abrir el PDF');
  }
}

export function _QuotesTab({ clientId, quotes }: Props) {
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission('commercial.quotes', 'create');

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-5 w-5" />
          Cotizaciones ({quotes.length})
        </CardTitle>
        {canCreate && (
          <Button size="sm" asChild>
            <Link href={`${QUOTES_PATH}/new?customerId=${clientId}`}>
              <Plus className="mr-2 h-4 w-4" />
              Nuevo presupuesto
            </Link>
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {quotes.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">Este cliente no tiene presupuestos.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b">
                <tr className="text-left">
                  <th className="px-3 pb-3">Número</th>
                  <th className="px-3 pb-3">Fecha</th>
                  <th className="hidden px-3 pb-3 md:table-cell">Vence</th>
                  <th className="px-3 pb-3">Estado</th>
                  <th className="px-3 pb-3 text-right">Total</th>
                  <th className="px-3 pb-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((quote) => (
                  <tr key={quote.id} className="border-b hover:bg-muted/50">
                    <td className="px-3 py-3 font-mono text-xs">
                      <Link href={`${QUOTES_PATH}/${quote.id}`} className="hover:underline">
                        {quote.number}
                      </Link>
                    </td>
                    <td className="px-3 py-3">{moment(quote.issueDate).format('DD/MM/YYYY')}</td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      {quote.expirationDate ? moment(quote.expirationDate).format('DD/MM/YYYY') : '-'}
                    </td>
                    <td className="px-3 py-3">
                      <QuoteStatusBadge status={quote.status} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-mono">
                      {formatCurrency(quote.total, quote.currency)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {quote.lastAttachmentId ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => quote.lastAttachmentId && openLastPdf(quote.lastAttachmentId)}
                          title={`Ver el último PDF (${quote.attachmentsCount} en total)`}
                        >
                          <Paperclip className="mr-1 h-4 w-4" />
                          {quote.attachmentsCount}
                          <ExternalLink className="ml-1 h-3 w-3" />
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
