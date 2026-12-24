import type { ReactNode } from 'react';

import { checkPermission } from '@/shared/lib/permissions';
import { getEntityContacts } from '@/modules/commercial/features/contacts/entity';
import { getEntityOpportunities } from '@/modules/commercial/features/opportunities/queries.server';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { _FollowupWorkspace } from './components/_FollowupWorkspace';
import { getEntityFollowup, getFollowupQuoteOptions } from './queries.server';

interface Props {
  target: FollowupTarget;
  /** Panel de contactos de la empresa (_EntityContactsPanel). */
  contactsSlot: ReactNode;
  /** Lo que cada ficha agregue debajo, como los presupuestos del lead. */
  asideSlot?: ReactNode;
}

/** Historial, compromisos y correos de un lead o cliente. No renderiza nada sin permiso de ver el seguimiento. */
export async function FollowupSection({ target, contactsSlot, asideSlot }: Props) {
  const { allowed } = await checkPermission('commercial.followup', 'view');
  if (!allowed) return null;
  const canSeeContacts = (await checkPermission('commercial.contacts', 'view')).allowed;
  const canSeeQuotes = (await checkPermission('commercial.quotes', 'view')).allowed;

  const canSeeOpportunities = (await checkPermission('commercial.opportunities', 'view')).allowed;

  const [data, contacts, quotes, opportunities] = await Promise.all([
    getEntityFollowup(target),
    canSeeContacts ? getEntityContacts(target) : Promise.resolve([]),
    canSeeQuotes ? getFollowupQuoteOptions(target) : Promise.resolve([]),
    canSeeOpportunities ? getEntityOpportunities(target) : Promise.resolve(null),
  ]);

  return (
    <_FollowupWorkspace
      target={target}
      data={data}
      contacts={contacts}
      quotes={quotes}
      opportunities={opportunities}
      contactsSlot={contactsSlot}
      asideSlot={asideSlot}
    />
  );
}
