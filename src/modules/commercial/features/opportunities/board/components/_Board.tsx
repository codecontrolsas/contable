'use client';

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type ScreenReaderInstructions,
} from '@dnd-kit/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import type { CrmOpportunityStage } from '@/generated/prisma/enums';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { useIsMobile } from '@/shared/hooks/use-mobile';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { opportunityStageLabels } from '@/shared/utils/mappers';
import { getBoard } from '../../queries.server';
import type { OpportunityBoard, OpportunityCard } from '../../types';
import { filterBoard, type BoardFilter } from '../board-filters';
import { OPPORTUNITY_BOARD_QUERY_KEY } from '../query-keys';
import { applyOverrides } from '../stage-change-reducer';
import { _BoardColumn } from './_BoardColumn';
import { _BoardFilters } from './_BoardFilters';
import { _LossReasonDialog } from './_LossReasonDialog';
import { _OpportunityCardBody } from './_OpportunityCardBody';
import { _OpportunityFormDialog } from './_OpportunityFormDialog';
import { _WonConversionDialog } from './_WonConversionDialog';
import { useStageChange } from './useStageChange';

const OPEN_STAGES = ['CONTACT', 'QUOTE_SENT', 'NEGOTIATION'] as const;
const ALL_STAGES: CrmOpportunityStage[] = [...OPEN_STAGES, 'WON', 'LOST'];

/**
 * Gana la columna bajo el puntero; solo si no hay ninguna (arrastre con teclado) se usa el mayor solapamiento.
 * Sin esto, Perdido (angosta, al lado de Ganado) perdía contra la columna más ancha.
 */
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

const screenReaderInstructions: ScreenReaderInstructions = {
  draggable:
    'Para mover la oportunidad, presioná la barra espaciadora. Con las flechas elegí la etapa y volvé a presionar espacio para soltarla; con Escape se cancela.',
};

const stageName = (id: string | number | undefined) => opportunityStageLabels[id as CrmOpportunityStage] ?? 'otra zona';
const cardName = (active: { data: { current?: Record<string, unknown> } }) =>
  (active.data.current?.card as OpportunityCard | undefined)?.name ?? 'la oportunidad';

const announcements: Announcements = {
  onDragStart: ({ active }) => `Tomaste "${cardName(active)}".`,
  onDragOver: ({ active, over }) =>
    over ? `"${cardName(active)}" está sobre la etapa ${stageName(over.id)}.` : `"${cardName(active)}" ya no está sobre ninguna etapa.`,
  onDragEnd: ({ active, over }) =>
    over ? `Soltaste "${cardName(active)}" en la etapa ${stageName(over.id)}.` : `Soltaste "${cardName(active)}" fuera de las etapas.`,
  onDragCancel: ({ active }) => `Se canceló el movimiento de "${cardName(active)}".`,
};

interface Props {
  initialBoard: OpportunityBoard;
  /** Se llama con el id de la oportunidad al tocar una tarjeta (lo usa el panel lateral). */
  onOpen?: (id: string) => void;
}

export function _Board({ initialBoard, onOpen }: Props) {
  const { hasPermission } = usePermissions();
  const canMove = hasPermission('commercial.opportunities', 'update');
  const canCreate = hasPermission('commercial.opportunities', 'create');
  const canConvert = hasPermission('commercial.leads', 'view') && hasPermission('commercial.leads', 'approve');
  const isMobile = useIsMobile();

  const [filter, setFilter] = useState<BoardFilter>('all');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [dragged, setDragged] = useState<OpportunityCard | null>(null);

  const { data = initialBoard } = useQuery({
    queryKey: OPPORTUNITY_BOARD_QUERY_KEY,
    queryFn: getBoard,
    initialData: initialBoard,
    staleTime: 30_000,
  });
  const stageChange = useStageChange(canConvert);
  const board = useMemo(
    () => filterBoard(applyOverrides(data, stageChange.overrides), filter, search),
    [data, stageChange.overrides, filter, search]
  );
  const cardsOf = (stage: CrmOpportunityStage) =>
    stage === 'WON' ? board.won : stage === 'LOST' ? board.lost : board.open[stage];

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const onDragStart = (event: DragStartEvent) => setDragged((event.active.data.current?.card as OpportunityCard) ?? null);
  const onDragEnd = (event: DragEndEvent) => {
    setDragged(null);
    const card = event.active.data.current?.card as OpportunityCard | undefined;
    const to = event.over?.id as CrmOpportunityStage | undefined;
    if (card && to) stageChange.requestMove(card, to);
  };

  const column = (stage: CrmOpportunityStage, collapsible = false) => (
    <_BoardColumn
      key={stage}
      stage={stage}
      cards={cardsOf(stage)}
      collapsible={collapsible}
      canMove={canMove}
      isMobile={isMobile}
      onMove={stageChange.requestMove}
      onOpen={onOpen}
    />
  );

  return (
    <div className="space-y-4">
      <_BoardFilters
        filter={filter}
        onFilterChange={setFilter}
        search={search}
        onSearchChange={setSearch}
        onCreate={canCreate ? () => setCreating(true) : undefined}
      />

      <DndContext
        id="opportunity-board"
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={{ screenReaderInstructions, announcements }}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragged(null)}
      >
        {isMobile ? (
          <Tabs defaultValue="CONTACT">
            <TabsList className="h-auto w-full flex-wrap justify-start">
              {ALL_STAGES.map((stage) => (
                <TabsTrigger key={stage} value={stage}>
                  {opportunityStageLabels[stage]} ({cardsOf(stage).length})
                </TabsTrigger>
              ))}
            </TabsList>
            {ALL_STAGES.map((stage) => (
              <TabsContent key={stage} value={stage}>
                {column(stage)}
              </TabsContent>
            ))}
          </Tabs>
        ) : (
          <div className="flex items-start gap-3">
            {OPEN_STAGES.map((stage) => column(stage))}
            {column('WON', true)}
            {column('LOST', true)}
          </div>
        )}
        <DragOverlay>
          {dragged ? (
            <div className="rounded-lg border bg-card p-3 shadow-lg">
              <_OpportunityCardBody card={dragged} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {creating && <_OpportunityFormDialog onClose={() => setCreating(false)} />}
      {stageChange.pendingLoss && (
        <_LossReasonDialog onCancel={stageChange.cancelLoss} onConfirm={stageChange.confirmLoss} />
      )}
      {stageChange.conversion && (
        <_WonConversionDialog conversion={stageChange.conversion} onClose={stageChange.closeConversion} />
      )}
    </div>
  );
}
