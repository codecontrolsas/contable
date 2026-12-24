'use client';

import { useDroppable } from '@dnd-kit/core';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import type { CrmOpportunityStage } from '@/generated/prisma/enums';
import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/shared/lib/utils';
import { opportunityStageLabels } from '@/shared/utils/mappers';
import type { OpportunityCard } from '../../types';
import { _OpportunityCard } from './_OpportunityCard';

interface Props {
  stage: CrmOpportunityStage;
  cards: OpportunityCard[];
  /** Ganado / Perdido en escritorio: angostas y expandibles. */
  collapsible?: boolean;
  canMove: boolean;
  isMobile: boolean;
  onMove: (card: OpportunityCard, stage: CrmOpportunityStage) => void;
  onOpen?: (id: string) => void;
}

export function _BoardColumn({ stage, cards, collapsible = false, canMove, isMobile, onMove, onOpen }: Props) {
  const [collapsed, setCollapsed] = useState(true);
  const { setNodeRef, isOver } = useDroppable({ id: stage, disabled: !canMove || isMobile });
  const isCollapsed = collapsible && collapsed;

  return (
    <section
      ref={setNodeRef}
      aria-label={opportunityStageLabels[stage]}
      className={cn(
        'flex min-h-40 flex-col rounded-lg bg-muted/40 p-2 transition-colors',
        isCollapsed ? 'w-12 shrink-0 items-center' : collapsible ? 'w-72 shrink-0' : 'min-w-0 flex-1',
        isOver && 'bg-primary/10 ring-2 ring-primary/40'
      )}
    >
      {isCollapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex flex-col items-center gap-2 text-sm font-medium"
          aria-label={`Expandir ${opportunityStageLabels[stage]}`}
        >
          <ChevronLeft className="h-4 w-4" />
          <Badge variant="secondary">{cards.length}</Badge>
          <span className="[writing-mode:vertical-rl]">{opportunityStageLabels[stage]}</span>
        </button>
      ) : (
        <>
          <header className="mb-2 flex items-center gap-2 px-1">
            <h2 className="text-sm font-semibold">{opportunityStageLabels[stage]}</h2>
            <Badge variant="secondary">{cards.length}</Badge>
            {collapsible && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                className="ml-auto text-muted-foreground"
                aria-label={`Contraer ${opportunityStageLabels[stage]}`}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </header>
          <div className="space-y-2">
            {cards.length === 0 && <p className="px-1 py-4 text-center text-xs text-muted-foreground">Sin oportunidades</p>}
            {cards.map((card) => (
              <_OpportunityCard key={card.id} card={card} canMove={canMove} isMobile={isMobile} onMove={onMove} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
