'use client';

import { Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { CrmCommitmentParty } from '@/generated/prisma/enums';
import type { EntityOpportunities } from '@/modules/commercial/features/opportunities/types';
import { _EntityOpportunitiesPanel } from '@/modules/commercial/features/opportunities/entity';
import { _ActiveRunsBanner } from '@/modules/commercial/features/sequences/runs/_ActiveRunsBanner';
import { _StartSequenceButton } from '@/modules/commercial/features/sequences/runs/_StartSequenceButton';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import type { ActivityItem, CommitmentItem, EmailItem, EntityFollowup, QuoteOption } from '../types';
import { _ActivityFormDialog } from './_ActivityFormDialog';
import { _CollapsibleSection } from './_CollapsibleSection';
import { _CommitmentFormDialog } from './_CommitmentFormDialog';
import { _CommitmentsPanel } from './_CommitmentsPanel';
import { _EmailFormDialog } from './_EmailFormDialog';
import { _EmailsPanel } from './_EmailsPanel';
import { _OpportunityFilter, ALL_OPPORTUNITIES } from './_OpportunityFilter';
import { _Timeline } from './_Timeline';

type DialogState =
  | { kind: 'activity'; item: ActivityItem | null }
  | { kind: 'commitment'; item: CommitmentItem | null; party?: CrmCommitmentParty }
  | { kind: 'email'; item: EmailItem | null }
  | null;

interface Props {
  target: FollowupTarget;
  data: EntityFollowup;
  contacts: EntityContact[];
  quotes: QuoteOption[];
  /** null si el usuario no puede ver oportunidades */
  opportunities: EntityOpportunities | null;
  contactsSlot: ReactNode;
  asideSlot?: ReactNode;
}

export function _FollowupWorkspace({ target, data, contacts, quotes, opportunities, contactsSlot, asideSlot }: Props) {
  const { hasPermission } = usePermissions();
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);
  const [filterId, setFilterId] = useState(ALL_OPPORTUNITIES);
  const open = opportunities?.open ?? [];
  const all = opportunities ? [...opportunities.open, ...opportunities.closed] : [];
  // Si la oportunidad elegida ya no está en la lista (por ejemplo, se eliminó), vuelve a "Todas"
  const effectiveFilterId = all.some((o) => o.id === filterId) ? filterId : ALL_OPPORTUNITIES;
  const activities =
    effectiveFilterId === ALL_OPPORTUNITIES
      ? data.activities
      : data.activities.filter((a) => a.opportunityId === effectiveFilterId);
  const defaultOpportunityId = effectiveFilterId === ALL_OPPORTUNITIES ? undefined : effectiveFilterId;

  return (
    <div className="space-y-4">
      {hasPermission('commercial.followup', 'create') && (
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
          <_StartSequenceButton target={target} />
        </div>
      )}

      <_ActiveRunsBanner target={target} />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* En móvil la columna derecha va primero */}
        <div className="order-2 min-w-0 lg:order-1">
          {all.length > 0 && <_OpportunityFilter opportunities={all} value={effectiveFilterId} onChange={setFilterId} />}
          <_Timeline activities={activities} onEdit={(item) => setDialog({ kind: 'activity', item })} />
        </div>
        <aside className="order-1 min-w-0 space-y-6 lg:order-2">
          {opportunities && (
            <_CollapsibleSection title="Oportunidades" defaultOpen>
              <_EntityOpportunitiesPanel target={target} opportunities={opportunities} />
            </_CollapsibleSection>
          )}
          <_CollapsibleSection title="Compromisos" defaultOpen>
            <_CommitmentsPanel
              commitments={data.commitments}
              onCreate={(party) => setDialog({ kind: 'commitment', item: null, party })}
              onEdit={(item) => setDialog({ kind: 'commitment', item })}
            />
          </_CollapsibleSection>
          <_CollapsibleSection title="Correos">
            <_EmailsPanel
              emails={data.emails}
              onCreate={() => setDialog({ kind: 'email', item: null })}
              onEdit={(item) => setDialog({ kind: 'email', item })}
            />
          </_CollapsibleSection>
          {contactsSlot && <_CollapsibleSection title="Contactos">{contactsSlot}</_CollapsibleSection>}
          {asideSlot && <_CollapsibleSection title="Presupuestos y más">{asideSlot}</_CollapsibleSection>}
        </aside>
      </div>

      {dialog?.kind === 'activity' && (
        <_ActivityFormDialog
          target={target}
          contacts={contacts}
          activity={dialog.item}
          opportunities={open}
          defaultOpportunityId={defaultOpportunityId}
          onClose={close}
        />
      )}
      {dialog?.kind === 'commitment' && (
        <_CommitmentFormDialog
          target={target}
          contacts={contacts}
          commitment={dialog.item}
          defaultParty={dialog.party}
          opportunities={open}
          defaultOpportunityId={defaultOpportunityId}
          onClose={close}
        />
      )}
      {dialog?.kind === 'email' && (
        <_EmailFormDialog
          target={target}
          contacts={contacts}
          quotes={quotes}
          email={dialog.item}
          opportunities={open}
          defaultOpportunityId={defaultOpportunityId}
          onClose={close}
        />
      )}
    </div>
  );
}
