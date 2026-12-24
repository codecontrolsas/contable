import { notFound, redirect } from 'next/navigation';

import { _EntityContactsPanel, getEntityContacts } from '@/modules/commercial/features/contacts/entity';
import { FollowupSection } from '@/modules/commercial/features/followup';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { checkPermission } from '@/shared/lib/permissions';
import { getLeadDetail } from './actions.server';
import { _LeadHeader } from './components/_LeadHeader';
import { _LeadQuotesPanel } from './components/_LeadQuotesPanel';

interface Props {
  id: string;
}

export async function LeadDetail({ id }: Props) {
  const lead = await getLeadDetail(id);
  if (!lead) notFound();

  // Un lead convertido sigue su historia en la ficha del cliente
  if (lead.status === 'CONVERTED' && lead.convertedToClientId) {
    redirect(`/dashboard/company/commercial/clients/${lead.convertedToClientId}?tab=followup`);
  }

  const target = { kind: 'lead', id } as const;
  const canSeeContacts = (await checkPermission('commercial.contacts', 'view')).allowed;
  const canSeeQuotes = (await checkPermission('commercial.quotes', 'view')).allowed;
  const contacts = canSeeContacts ? await getEntityContacts(target) : [];

  return (
    <PermissionGuard module="commercial.leads" action="view" redirect>
      <div className="space-y-6">
        <_LeadHeader lead={lead} />
        <FollowupSection
          target={target}
          contactsSlot={canSeeContacts ? <_EntityContactsPanel target={target} contacts={contacts} /> : null}
          asideSlot={canSeeQuotes ? <_LeadQuotesPanel quotes={lead.quotes} /> : null}
        />
      </div>
    </PermissionGuard>
  );
}
