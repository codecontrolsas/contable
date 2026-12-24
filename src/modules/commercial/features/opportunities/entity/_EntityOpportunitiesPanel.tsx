'use client';

import { ChevronDown, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { cn } from '@/shared/lib/utils';
import { opportunityStageLabels } from '@/shared/utils/mappers';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { _OpportunityFormDialog } from '../board/components/_OpportunityFormDialog';
import { _OpportunitySheet } from '../panel/_OpportunitySheet';
import type { EntityOpportunities, OpportunityCard } from '../types';

interface Props {
  target: FollowupTarget;
  opportunities: EntityOpportunities;
}

function _Row({ card, onOpen }: { card: OpportunityCard; onOpen: (id: string) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(card.id)}
        className="w-full rounded-md border p-2 text-left text-sm transition-colors hover:bg-muted/50"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate font-medium">{card.name}</span>
          <Badge variant="outline" className="shrink-0">
            {opportunityStageLabels[card.stage]}
          </Badge>
        </span>
        {card.nextStep ? (
          <span className="mt-1 block break-words text-xs text-muted-foreground">
            Próximo paso: {card.nextStep.description}
          </span>
        ) : (
          card.stalled && <span className="mt-1 block text-xs text-amber-600 dark:text-amber-500">{card.stalled.label}</span>
        )}
      </button>
    </li>
  );
}

/** Oportunidades del lead o cliente: abiertas con su etapa y próximo paso, cerradas colapsadas. */
export function _EntityOpportunitiesPanel({ target, opportunities }: Props) {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const { open, closed } = opportunities;

  return (
    <div className="space-y-2">
      {hasPermission('commercial.opportunities', 'create') && (
        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" />
          Nueva oportunidad
        </Button>
      )}
      {open.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay oportunidades abiertas.</p>
      ) : (
        <ul className="space-y-2">
          {open.map((card) => (
            <_Row key={card.id} card={card} onOpen={setSelectedId} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={showClosed}
            onClick={() => setShowClosed((v) => !v)}
            className="flex w-full items-center justify-between text-xs text-muted-foreground"
          >
            Cerradas ({closed.length})
            <ChevronDown className={cn('h-4 w-4 transition-transform', showClosed && 'rotate-180')} />
          </button>
          {showClosed && (
            <ul className="mt-2 space-y-2">
              {closed.map((card) => (
                <_Row key={card.id} card={card} onOpen={setSelectedId} />
              ))}
            </ul>
          )}
        </div>
      )}
      <_OpportunitySheet
        opportunityId={selectedId}
        onClose={() => {
          setSelectedId(null);
          router.refresh();
        }}
      />
      {creating && (
        <_OpportunityFormDialog target={target} onClose={() => setCreating(false)} onSaved={() => router.refresh()} />
      )}
    </div>
  );
}
