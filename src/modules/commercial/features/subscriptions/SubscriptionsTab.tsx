import { getClientSubscriptions } from './queries.server';
import { _SubscriptionsSection } from './components/_SubscriptionsSection';

/** Pestaña "Abonos" de la ficha del cliente. */
export async function SubscriptionsTab({ contractorId }: { contractorId: string }) {
  const subscriptions = await getClientSubscriptions(contractorId);
  return <_SubscriptionsSection contractorId={contractorId} subscriptions={subscriptions} />;
}
