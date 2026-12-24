import moment from 'moment';
import { AlertTriangle, CalendarClock } from 'lucide-react';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { formatCurrency } from '@/shared/utils/formatters';
import type { OpportunityCard } from '../../types';

interface Props {
  card: OpportunityCard;
  /** Muestra "Marcar ganada" en el aviso de presupuesto aceptado. */
  onMarkWon?: () => void;
}

/** Contenido de una tarjeta del tablero (también se usa como imagen mientras se arrastra). */
export function _OpportunityCardBody({ card, onMarkWon }: Props) {
  const { nextStep } = card;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <span className="truncate text-xs text-muted-foreground">{card.target.name}</span>
        <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-[10px]">
          {card.target.kind === 'lead' ? 'Lead' : 'Cliente'}
        </Badge>
      </div>
      <p className="text-sm font-medium leading-snug">{card.name}</p>
      {card.isRenewal && (
        <Badge variant="secondary" className="px-1.5 py-0 text-[10px]" data-testid="renewal-badge">
          Renovación
        </Badge>
      )}

      {nextStep && (
        <div className="flex items-start gap-1.5 text-xs">
          <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 break-words">
            {nextStep.description} · {moment(nextStep.dueDate, 'YYYY-MM-DD').format('DD/MM')}
            {card.nextStepTag && (
              <span className="block text-[10px] text-muted-foreground" data-testid="sequence-tag">
                {card.nextStepTag}
              </span>
            )}
          </span>
          {card.isOverdue && <Badge variant="destructive">Vencido</Badge>}
          {!card.isOverdue && card.isToday && <Badge>Hoy</Badge>}
        </div>
      )}

      {card.stalled && (
        <p className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-500">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {card.stalled.label}
        </p>
      )}

      {card.acceptedQuote && card.stage !== 'WON' && card.stage !== 'LOST' && (
        <div className="space-y-1 rounded-md bg-green-50 p-2 text-xs text-green-800 dark:bg-green-950 dark:text-green-300">
          <p>Presupuesto {card.acceptedQuote.number} aceptado — ¿marcar como ganada?</p>
          {onMarkWon && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onMarkWon();
              }}
            >
              Marcar ganada
            </Button>
          )}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        {card.amount ? formatCurrency(card.amount.amount, card.amount.currency) : 'Sin monto'}
        {card.expectedCloseDate && ` · Cierre ${moment(card.expectedCloseDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}`}
      </p>
    </div>
  );
}
