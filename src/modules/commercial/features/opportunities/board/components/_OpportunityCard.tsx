'use client';

import { useDraggable } from '@dnd-kit/core';

import type { CrmOpportunityStage } from '@/generated/prisma/enums';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { cn } from '@/shared/lib/utils';
import { opportunityStageLabels } from '@/shared/utils/mappers';
import type { OpportunityCard } from '../../types';
import { _OpportunityCardBody } from './_OpportunityCardBody';

const STAGES = Object.keys(opportunityStageLabels) as CrmOpportunityStage[];

interface Props {
  card: OpportunityCard;
  /** Se puede mover (permiso de actualizar). */
  canMove: boolean;
  /** Mobile: sin arrastrar, con selector de etapa. */
  isMobile: boolean;
  onMove: (card: OpportunityCard, stage: CrmOpportunityStage) => void;
  onOpen?: (id: string) => void;
}

export function _OpportunityCard({ card, canMove, isMobile, onMove, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: card.id,
    data: { card },
    disabled: !canMove || isMobile,
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={onOpen ? () => onOpen(card.id) : undefined}
      className={cn(
        'rounded-lg border bg-card p-3 shadow-sm',
        canMove && !isMobile && 'cursor-grab touch-none',
        onOpen && 'hover:border-primary/50',
        isDragging && 'opacity-40'
      )}
    >
      <_OpportunityCardBody card={card} onMarkWon={canMove ? () => onMove(card, 'WON') : undefined} />
      {canMove && isMobile && (
        <Select value={card.stage} onValueChange={(v) => onMove(card, v as CrmOpportunityStage)}>
          <SelectTrigger className="mt-2 h-8 text-xs" onClick={(e) => e.stopPropagation()} aria-label="Cambiar etapa">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STAGES.map((stage) => (
              <SelectItem key={stage} value={stage}>
                {opportunityStageLabels[stage]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
