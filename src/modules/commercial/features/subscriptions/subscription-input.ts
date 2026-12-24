import type { ClientSubscription } from './types';
import type { SubscriptionInput } from './validators';

/** Valores iniciales del formulario de edición: incluye las notas para no borrarlas al guardar. */
export const subscriptionToInput = (s: ClientSubscription): { id: string } & SubscriptionInput => ({
  id: s.id,
  name: s.name,
  amount: s.amount,
  currency: s.currency,
  startDate: s.startDate,
  endDate: s.endDate,
  notes: s.notes ?? '',
});
