'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import moment from 'moment';
import { useForm } from 'react-hook-form';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Textarea } from '@/shared/components/ui/textarea';
import { cn } from '@/shared/lib/utils';
import { crmActivityTypeLabels } from '@/shared/utils/mappers';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import { pickDefaultOpportunity, type OpportunityOption } from '@/modules/commercial/shared/followup/default-opportunity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createActivity, updateActivity } from '../activity-actions.server';
import type { ActivityItem } from '../types';
import { activityInputSchema, type ActivityInput } from '../validators';
import { MANUAL_ACTIVITY_TYPES, activityIcons } from './activity-icons';
import { _ActivityCommitmentFields } from './_ActivityCommitmentFields';
import { _ContactSelect } from './_ContactSelect';
import { _OpportunitySelect } from './_OpportunitySelect';
import { useFollowupAction } from './useFollowupAction';

const LOCAL_FORMAT = 'YYYY-MM-DDTHH:mm';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
  activity: ActivityItem | null;
  /** Oportunidades elegibles; sin ellas el campo no se muestra. */
  opportunities?: OpportunityOption[];
  defaultOpportunityId?: string | null;
  onClose: () => void;
}

export function _ActivityFormDialog({
  target,
  contacts,
  activity,
  opportunities = [],
  defaultOpportunityId,
  onClose,
}: Props) {
  const run = useFollowupAction();
  const form = useForm<ActivityInput>({
    resolver: zodResolver(activityInputSchema),
    defaultValues: {
      type: activity && activity.type !== 'SYSTEM' ? activity.type : 'CALL',
      occurredAt: moment(activity?.occurredAt).format(LOCAL_FORMAT),
      summary: activity?.summary ?? '',
      agreements: activity?.agreements ?? '',
      contactId: activity?.contactId ?? undefined,
      // Al editar se conserva la oportunidad actual; al crear rige la regla de preselección
      opportunityId: activity ? activity.opportunityId ?? undefined : pickDefaultOpportunity(opportunities, defaultOpportunityId),
      commitment: undefined,
    },
  });

  const onSubmit = async (values: ActivityInput) => {
    const input = { ...values, occurredAt: moment(values.occurredAt).toISOString() };
    const ok = await run(
      () => (activity ? updateActivity(activity.id, input) : createActivity(target, input)),
      activity ? 'Actividad actualizada' : 'Actividad registrada'
    );
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{activity ? 'Editar actividad' : 'Registrar actividad'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {MANUAL_ACTIVITY_TYPES.map((t) => {
                      const Icon = activityIcons[t];
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => field.onChange(t)}
                          className={cn(
                            'flex flex-col items-center gap-1 rounded-md border p-2 text-xs transition-colors',
                            field.value === t ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'
                          )}
                        >
                          <Icon className="h-4 w-4" />
                          {crmActivityTypeLabels[t]}
                        </button>
                      );
                    })}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="occurredAt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Fecha y hora</FormLabel>
                    <FormControl>
                      <Input type="datetime-local" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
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
            </div>
            <FormField
              control={form.control}
              name="summary"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Resumen</FormLabel>
                  <FormControl>
                    <Input maxLength={200} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="agreements"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>En qué quedamos</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} value={field.value ?? ''} />
                  </FormControl>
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
            {!activity && <_ActivityCommitmentFields form={form} />}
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
