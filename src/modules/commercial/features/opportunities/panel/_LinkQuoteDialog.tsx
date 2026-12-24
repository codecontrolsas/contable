'use client';

import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { formatCurrency } from '@/shared/utils/formatters';
import { QUOTE_STATUS_LABELS } from '@/modules/commercial/features/quotes/shared/validators';
import type { OpportunityQuote } from '../types';

interface Props {
  quotes: OpportunityQuote[];
  saving: boolean;
  onLink: (quoteId: string) => void;
  onClose: () => void;
}

/** Elige uno de los presupuestos de la empresa que todavía no tienen oportunidad. */
export function _LinkQuoteDialog({ quotes, saving, onLink, onClose }: Props) {
  const [quoteId, setQuoteId] = useState('');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Vincular presupuesto</DialogTitle>
        </DialogHeader>
        {quotes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Esta empresa no tiene presupuestos sin oportunidad.</p>
        ) : (
          <Select value={quoteId} onValueChange={setQuoteId}>
            <SelectTrigger aria-label="Presupuesto">
              <SelectValue placeholder="Elegí un presupuesto" />
            </SelectTrigger>
            <SelectContent>
              {quotes.map((q) => (
                <SelectItem key={q.id} value={q.id}>
                  {q.number} · {QUOTE_STATUS_LABELS[q.status] ?? q.status} · {formatCurrency(q.total, q.currency)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={!quoteId || saving} onClick={() => onLink(quoteId)}>
            {saving ? 'Vinculando…' : 'Vincular'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
