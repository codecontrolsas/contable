'use client';

import { useQuery } from '@tanstack/react-query';
import { FileText, Plus } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { getCustomerPendingQuoteLines } from '../actions.server';
import { pendingLineBlocker, type PendingQuoteLine } from '../../shared/quote-line-to-invoice';

interface QuotePendingPanelProps {
  customerId: string;
  invoiceCurrency: 'ARS' | 'USD';
  invoiceQuoteLineIds: string[];
  invoiceHasLines: boolean;
  onAdd: (line: PendingQuoteLine) => void;
}

const fmtQty = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });
const fmtPrice = (value: number, currency: string) =>
  `${currency === 'ARS' ? '$' : currency} ${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Ítems pendientes de los presupuestos aceptados del cliente, para agregarlos a la factura */
export function _QuotePendingPanel({
  customerId,
  invoiceCurrency,
  invoiceQuoteLineIds,
  invoiceHasLines,
  onAdd,
}: QuotePendingPanelProps) {
  const { data: lines = [] } = useQuery({
    queryKey: ['pending-quote-lines', customerId],
    queryFn: () => getCustomerPendingQuoteLines(customerId),
    enabled: !!customerId,
  });

  if (lines.length === 0) return null;

  const quotes = [...new Map(lines.map((l) => [l.quoteId, l])).values()];

  return (
    <Card className="p-6" data-testid="invoice-quote-pending-panel">
      <h3 className="text-lg font-semibold mb-1">Pendiente de presupuestos aceptados</h3>
      <p className="text-sm text-muted-foreground mb-4">
        Agregá a la factura los ítems que faltan facturar. Las líneas a consumo se cargan con lo consumido.
      </p>
      <div className="space-y-4">
        {quotes.map((quote) => (
          <div key={quote.quoteId} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <FileText className="h-4 w-4 text-muted-foreground" />
              {quote.quoteNumber}
              {quote.quoteVersion > 1 && <span className="text-muted-foreground">· v{quote.quoteVersion}</span>}
              <Badge variant="outline">{quote.currency}</Badge>
            </div>
            {quote.hasGlobalDiscount && (
              <p className="text-xs text-orange-600">
                Este presupuesto tiene un descuento global que no se traslada a la factura.
              </p>
            )}
            <div className="divide-y rounded-md border">
              {lines
                .filter((l) => l.quoteId === quote.quoteId)
                .map((line) => {
                  const blocker = pendingLineBlocker(line, {
                    currency: invoiceCurrency,
                    hasLines: invoiceHasLines,
                    quoteLineIds: invoiceQuoteLineIds,
                  });
                  return (
                    <div
                      key={line.quoteLineId}
                      className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{line.description}</div>
                        <div className="text-xs text-muted-foreground">
                          {fmtPrice(line.unitPrice, line.currency)}
                          {' · '}
                          {line.pending == null
                            ? `A consumo (facturado: ${fmtQty(line.invoicedQty)})`
                            : `Pendiente ${fmtQty(line.pending)} de ${fmtQty(line.quantity)}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {blocker && <span className="text-xs text-muted-foreground">{blocker}</span>}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!!blocker}
                          onClick={() => onAdd(line)}
                          data-testid={`invoice-quote-pending-add-${line.quoteLineId}`}
                        >
                          <Plus className="h-4 w-4 mr-1" />
                          Agregar
                        </Button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
