'use client';

import { useQuery } from '@tanstack/react-query';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/shared/components/ui/sheet';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { getOpportunityDetail } from '../queries.server';
import { _LossReasonDialog } from '../board/components/_LossReasonDialog';
import { _WonConversionDialog } from '../board/components/_WonConversionDialog';
import { useStageChange } from '../board/components/useStageChange';
import { opportunityDetailQueryKey } from '../board/query-keys';
import { _AcceptedQuoteBanner } from './_AcceptedQuoteBanner';
import { _OpportunityFollowup } from './_OpportunityFollowup';
import { _OpportunityHeader } from './_OpportunityHeader';
import { _OpportunityQuotes } from './_OpportunityQuotes';

interface Props {
  /** Id de la oportunidad abierta; sin él el panel está cerrado. */
  opportunityId: string | null;
  onClose: () => void;
}

/** Panel lateral de una oportunidad: ficha, presupuestos y seguimiento sin salir del tablero. */
export function _OpportunitySheet({ opportunityId, onClose }: Props) {
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission('commercial.opportunities', 'update');
  const canDelete = hasPermission('commercial.opportunities', 'delete');
  const canConvert = hasPermission('commercial.leads', 'view') && hasPermission('commercial.leads', 'approve');
  const stageChange = useStageChange(canConvert);

  const { data: detail, isPending } = useQuery({
    queryKey: opportunityDetailQueryKey(opportunityId ?? ''),
    queryFn: () => getOpportunityDetail(opportunityId as string),
    enabled: !!opportunityId,
    retry: false,
  });

  const stage = detail ? (stageChange.overrides[detail.id] ?? detail.stage) : 'CONTACT';
  const isOpen = stage !== 'WON' && stage !== 'LOST';

  return (
    <>
      <Sheet open={!!opportunityId} onOpenChange={(open) => !open && onClose()}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{detail?.name ?? 'Oportunidad'}</SheetTitle>
            <SheetDescription className="sr-only">Detalle y seguimiento de la oportunidad</SheetDescription>
          </SheetHeader>
          <div className="space-y-6 px-4 pb-6">
            {isPending && opportunityId && <Skeleton className="h-40 w-full" />}
            {!isPending && !detail && <p className="text-sm text-muted-foreground">La oportunidad ya no existe.</p>}
            {detail && (
              <>
                <_OpportunityHeader
                  detail={detail}
                  stage={stage}
                  canUpdate={canUpdate}
                  canDelete={canDelete}
                  onStageChange={(to) => stageChange.requestMove(detail, to)}
                  onDeleted={onClose}
                />
                {isOpen && detail.acceptedQuote && (
                  <_AcceptedQuoteBanner
                    number={detail.acceptedQuote.number}
                    disabled={!!stageChange.overrides[detail.id]}
                    onMarkWon={canUpdate ? () => stageChange.requestMove(detail, 'WON') : undefined}
                  />
                )}
                {detail.followup && detail.target.id && (
                  <_OpportunityFollowup
                    opportunity={{ id: detail.id, name: detail.name }}
                    target={{ kind: detail.target.kind, id: detail.target.id }}
                    followup={detail.followup}
                  />
                )}
                {detail.quotes && (
                  <_OpportunityQuotes
                    opportunityId={detail.id}
                    quotes={detail.quotes}
                    linkableQuotes={detail.linkableQuotes ?? []}
                    canLink={canUpdate}
                  />
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
      {stageChange.pendingLoss && (
        <_LossReasonDialog onCancel={stageChange.cancelLoss} onConfirm={stageChange.confirmLoss} />
      )}
      {stageChange.conversion && (
        <_WonConversionDialog conversion={stageChange.conversion} onClose={stageChange.closeConversion} />
      )}
    </>
  );
}
