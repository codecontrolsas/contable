'use client';

import { useQuery } from '@tanstack/react-query';
import moment from 'moment';
import { History } from 'lucide-react';
import { Card } from '@/shared/components/ui/card';
import { getQuoteVersions } from '../actions.server';

const fmtQty = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });
const fmtPrice = (value: number, currency: string) =>
  `${currency === 'ARS' ? '$' : currency} ${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Historial de versiones anteriores del presupuesto y qué cambió en cada una */
export function _QuoteVersionHistory({ quoteId, currency }: { quoteId: string; currency: string }) {
  const { data: versions = [] } = useQuery({
    queryKey: ['quote-versions', quoteId],
    queryFn: () => getQuoteVersions(quoteId),
  });

  if (versions.length === 0) return null;

  return (
    <Card className="p-6" data-testid="quote-version-history">
      <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <History className="h-5 w-5 text-muted-foreground" />
        Historial de versiones
      </h3>
      <ol className="space-y-4">
        {[...versions].reverse().map((version) => (
          <li key={version.version} className="border-l-2 pl-4">
            <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
              <span className="font-medium">
                v{version.version} → v{version.version + 1}
              </span>
              <span className="text-muted-foreground">{moment(version.createdAt).format('DD/MM/YYYY HH:mm')}</span>
              {version.createdBy && <span className="text-muted-foreground">{version.createdBy}</span>}
            </div>
            {version.reason && <p className="text-sm mt-1">{version.reason}</p>}
            <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
              {version.changes.map((change) => (
                <li key={change.description}>
                  {change.description}:{' '}
                  {[
                    change.quantity && `cantidad ${fmtQty(change.quantity.from)} → ${fmtQty(change.quantity.to)}`,
                    change.unitPrice &&
                      `precio ${fmtPrice(change.unitPrice.from, currency)} → ${fmtPrice(change.unitPrice.to, currency)}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground mt-1">
              Total de la v{version.version}: {fmtPrice(version.total, currency)}
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
