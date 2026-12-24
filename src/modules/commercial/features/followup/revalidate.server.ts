import { revalidatePath } from 'next/cache';

/** Revalida las pantallas que muestran el seguimiento de un lead o cliente. */
export function revalidateFollowup(ids: { leadId: string | null; contractorId: string | null }): void {
  if (ids.leadId) revalidatePath(`/dashboard/company/commercial/leads/${ids.leadId}`);
  if (ids.contractorId) revalidatePath(`/dashboard/company/commercial/clients/${ids.contractorId}`);
  revalidatePath('/dashboard/company/commercial/followup');
  revalidatePath('/dashboard/company/commercial/leads');
  revalidatePath('/dashboard/company/commercial/opportunities');
  revalidatePath('/dashboard');
}
