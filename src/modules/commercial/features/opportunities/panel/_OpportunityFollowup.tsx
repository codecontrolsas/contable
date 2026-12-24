'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { CrmCommitmentParty } from '@/generated/prisma/enums';
import { getEntityContacts } from '@/modules/commercial/features/contacts/entity';
import { _ActivityFormDialog } from '@/modules/commercial/features/followup/components/_ActivityFormDialog';
import { _CommitmentFormDialog } from '@/modules/commercial/features/followup/components/_CommitmentFormDialog';
import { _CommitmentsPanel } from '@/modules/commercial/features/followup/components/_CommitmentsPanel';
import { _EmailFormDialog } from '@/modules/commercial/features/followup/components/_EmailFormDialog';
import { _Timeline } from '@/modules/commercial/features/followup/components/_Timeline';
import { _ActiveRunsBanner } from '@/modules/commercial/features/sequences/runs/_ActiveRunsBanner';
import { _StartSequenceButton } from '@/modules/commercial/features/sequences/runs/_StartSequenceButton';
import { getOpportunityQuoteOptions } from '../queries.server';
import type { ActivityItem, CommitmentItem, EmailItem, EntityFollowup } from '@/modules/commercial/features/followup/types';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';

type DialogState =
  | { kind: 'activity'; item: ActivityItem | null }
  | { kind: 'commitment'; item: CommitmentItem | null; party?: CrmCommitmentParty }
  | { kind: 'email'; item: EmailItem | null }
  | null;

interface Props {
  opportunity: { id: string; name: string };
  target: FollowupTarget;
  followup: EntityFollowup;
}

/** Seguimiento de la oportunidad: botones para registrar, compromisos pendientes e historial filtrado. */
export function _OpportunityFollowup({ opportunity, target, followup }: Props) {
  const { hasPermission } = usePermissions();
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);
  const canCreate = hasPermission('commercial.followup', 'create');

  const { data: contacts = [] } = useQuery({
    queryKey: ['opportunity-contacts', target.kind, target.id],
    queryFn: () => getEntityContacts(target),
    enabled: hasPermission('commercial.contacts', 'view'),
    staleTime: 60_000,
  });
  const { data: quotes = [] } = useQuery({
    queryKey: ['opportunity-quote-options', target.kind, target.id],
    queryFn: () => getOpportunityQuoteOptions(target),
    enabled: hasPermission('commercial.quotes', 'view'),
    staleTime: 60_000,
  });
  const opportunities = [{ id: opportunity.id, name: opportunity.name }];

  return (
    <div className="space-y-6">
      {canCreate && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setDialog({ kind: 'activity', item: null })}>
            <Plus className="mr-1 h-4 w-4" />
            Actividad
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'commitment', item: null })}>
            <Plus className="mr-1 h-4 w-4" />
            Compromiso
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'email', item: null })}>
            <Plus className="mr-1 h-4 w-4" />
            Correo
          </Button>
          <_StartSequenceButton target={target} opportunityId={opportunity.id} />
        </div>
      )}
      <_ActiveRunsBanner target={target} opportunityId={opportunity.id} />
      <_CommitmentsPanel
        commitments={followup.commitments}
        onCreate={(party) => setDialog({ kind: 'commitment', item: null, party })}
        onEdit={(item) => setDialog({ kind: 'commitment', item })}
      />
      <_Timeline activities={followup.activities} onEdit={(item) => setDialog({ kind: 'activity', item })} />

      {dialog?.kind === 'activity' && (
        <_ActivityFormDialog
          target={target}
          contacts={contacts}
          activity={dialog.item}
          opportunities={opportunities}
          defaultOpportunityId={opportunity.id}
          onClose={close}
        />
      )}
      {dialog?.kind === 'commitment' && (
        <_CommitmentFormDialog
          target={target}
          contacts={contacts}
          commitment={dialog.item}
          defaultParty={dialog.party}
          opportunities={opportunities}
          defaultOpportunityId={opportunity.id}
          onClose={close}
        />
      )}
      {dialog?.kind === 'email' && (
        <_EmailFormDialog
          target={target}
          contacts={contacts}
          quotes={quotes}
          email={dialog.item}
          opportunities={opportunities}
          defaultOpportunityId={opportunity.id}
          onClose={close}
        />
      )}
    </div>
  );
}
