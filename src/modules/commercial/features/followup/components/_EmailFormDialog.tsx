'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Textarea } from '@/shared/components/ui/textarea';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import { pickDefaultOpportunity, type OpportunityOption } from '@/modules/commercial/shared/followup/default-opportunity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createEmail, updateEmail } from '../email-actions.server';
import type { EmailItem, QuoteOption } from '../types';
import { emailInputSchema, type EmailInput } from '../validators';
import { _ContactSelect } from './_ContactSelect';
import { _OpportunitySelect } from './_OpportunitySelect';
import { useFollowupAction } from './useFollowupAction';

const NO_QUOTE = 'none';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
  quotes: QuoteOption[];
  email: EmailItem | null;
  /** Oportunidades elegibles; sin ellas el campo no se muestra. */
  opportunities?: OpportunityOption[];
  defaultOpportunityId?: string | null;
  onClose: () => void;
}

export function _EmailFormDialog({
  target,
  contacts,
  quotes,
  email,
  opportunities = [],
  defaultOpportunityId,
  onClose,
}: Props) {
  const run = useFollowupAction();
  const form = useForm<EmailInput>({
    resolver: zodResolver(emailInputSchema),
    defaultValues: {
      contactId: email?.contactId ?? undefined,
      toEmail: email?.toEmail ?? '',
      subject: email?.subject ?? '',
      body: email?.body ?? '',
      sendOn: email?.sendOn ?? undefined,
      quoteId: email?.quoteId ?? undefined,
      opportunityId: email ? email.opportunityId ?? undefined : pickDefaultOpportunity(opportunities, defaultOpportunityId),
    },
  });

  const pickContact = (id: string | undefined) => {
    form.setValue('contactId', id);
    const contact = contacts.find((c) => c.id === id);
    if (contact?.email) form.setValue('toEmail', contact.email, { shouldValidate: true });
  };

  const onSubmit = async (values: EmailInput) => {
    const input = { ...values, toEmail: values.toEmail?.trim() };
    const ok = await run(
      () => (email ? updateEmail(email.id, input) : createEmail(target, input)),
      email ? 'Correo actualizado' : 'Correo guardado'
    );
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{email ? 'Editar correo' : 'Nuevo correo'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="contactId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contacto</FormLabel>
                    <_ContactSelect contacts={contacts} value={field.value} onChange={pickContact} />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="toEmail"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Destinatario</FormLabel>
                    <FormControl>
                      <Input type="email" {...field} value={field.value ?? ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="subject"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Asunto</FormLabel>
                  <FormControl>
                    <Input maxLength={300} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="body"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cuerpo</FormLabel>
                  <FormControl>
                    <Textarea rows={12} className="font-mono text-sm" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="sendOn"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Enviar el (opcional)</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} value={field.value ?? ''} onChange={(e) => field.onChange(e.target.value || undefined)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="quoteId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Presupuesto vinculado (opcional)</FormLabel>
                    <Select value={field.value ?? NO_QUOTE} onValueChange={(v) => field.onChange(v === NO_QUOTE ? undefined : v)}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NO_QUOTE}>Sin presupuesto</SelectItem>
                        {quotes.map((q) => (
                          <SelectItem key={q.id} value={q.id}>
                            {q.number}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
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
