'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { FOLLOWUP_SUGGESTED_DAYS, addDaysKey, todayKey } from '@/shared/lib/followup';
import { crmCommitmentPartyLabels } from '@/shared/utils/mappers';
import type { CrmCommitmentParty } from '@/generated/prisma/enums';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import { pickDefaultOpportunity, type OpportunityOption } from '@/modules/commercial/shared/followup/default-opportunity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createCommitment, updateCommitment } from '../commitment-actions.server';
import type { CommitmentItem } from '../types';
import { commitmentInputSchema, type CommitmentInput } from '../validators';
import { _ContactSelect } from './_ContactSelect';
import { _OpportunitySelect } from './_OpportunitySelect';
import { useFollowupAction } from './useFollowupAction';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
  commitment: CommitmentItem | null;
  /** Parte preseleccionada al crear. */
  defaultParty?: CrmCommitmentParty;
  /** Oportunidades elegibles; sin ellas el campo no se muestra. */
  opportunities?: OpportunityOption[];
  defaultOpportunityId?: string | null;
  onClose: () => void;
}

export function _CommitmentFormDialog({
  target,
  contacts,
  commitment,
  defaultParty = 'US',
  opportunities = [],
  defaultOpportunityId,
  onClose,
}: Props) {
  const run = useFollowupAction();
  const form = useForm<CommitmentInput>({
    resolver: zodResolver(commitmentInputSchema),
    defaultValues: {
      description: commitment?.description ?? '',
      party: commitment?.party ?? defaultParty,
      dueDate: commitment?.dueDate ?? addDaysKey(todayKey(), FOLLOWUP_SUGGESTED_DAYS),
      contactId: commitment?.contactId ?? undefined,
      opportunityId: commitment
        ? commitment.opportunityId ?? undefined
        : pickDefaultOpportunity(opportunities, defaultOpportunityId),
    },
  });

  const onSubmit = async (values: CommitmentInput) => {
    const ok = await run(
      () => (commitment ? updateCommitment(commitment.id, values) : createCommitment(target, values)),
      commitment ? 'Compromiso actualizado' : 'Compromiso creado'
    );
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{commitment ? 'Editar compromiso' : 'Nuevo compromiso'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descripción</FormLabel>
                  <FormControl>
                    <Input maxLength={200} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="party"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quién se compromete</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {(['US', 'THEM'] as const).map((p) => (
                          <SelectItem key={p} value={p}>
                            {crmCommitmentPartyLabels[p]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="dueDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Fecha</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="contactId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contacto</FormLabel>
                  <_ContactSelect contacts={contacts} value={field.value} onChange={field.onChange} />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="opportunityId"
              render={({ field }) => (
                <_OpportunitySelect opportunities={opportunities} value={field.value} onChange={field.onChange} />
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Guardando…' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
