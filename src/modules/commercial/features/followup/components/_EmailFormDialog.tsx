'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Textarea } from '@/shared/components/ui/textarea';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createEmail, updateEmail } from '../email-actions.server';
import type { EmailItem, QuoteOption } from '../types';
import { emailInputSchema } from '../validators';
import { _ContactSelect } from './_ContactSelect';
import { useFollowupAction } from './useFollowupAction';

const NO_QUOTE = 'none';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
  quotes: QuoteOption[];
  email: EmailItem | null;
  onClose: () => void;
}

export function _EmailFormDialog({ target, contacts, quotes, email, onClose }: Props) {
  const run = useFollowupAction();
  const [contactId, setContactId] = useState(email?.contactId ?? undefined);
  const [toEmail, setToEmail] = useState(email?.toEmail ?? '');
  const [subject, setSubject] = useState(email?.subject ?? '');
  const [body, setBody] = useState(email?.body ?? '');
  const [sendOn, setSendOn] = useState(email?.sendOn ?? '');
  const [quoteId, setQuoteId] = useState(email?.quoteId ?? NO_QUOTE);
  const [saving, setSaving] = useState(false);

  const pickContact = (id: string | undefined) => {
    setContactId(id);
    const contact = contacts.find((c) => c.id === id);
    if (contact?.email) setToEmail(contact.email);
  };

  const submit = async () => {
    const parsed = emailInputSchema.safeParse({
      contactId,
      toEmail: toEmail.trim(),
      subject,
      body,
      sendOn: sendOn || undefined,
      quoteId: quoteId === NO_QUOTE ? undefined : quoteId,
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? 'Revisá los datos');
    setSaving(true);
    const ok = await run(
      () => (email ? updateEmail(email.id, parsed.data) : createEmail(target, parsed.data)),
      email ? 'Correo actualizado' : 'Correo guardado'
    );
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{email ? 'Editar correo' : 'Nuevo correo'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Contacto</Label>
              <_ContactSelect contacts={contacts} value={contactId} onChange={pickContact} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email-to">Destinatario</Label>
              <Input id="email-to" type="email" value={toEmail} onChange={(e) => setToEmail(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email-subject">Asunto</Label>
            <Input id="email-subject" maxLength={300} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email-body">Cuerpo</Label>
            <Textarea id="email-body" rows={12} className="font-mono text-sm" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="email-send-on">Enviar el (opcional)</Label>
              <Input id="email-send-on" type="date" value={sendOn} onChange={(e) => setSendOn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Presupuesto vinculado (opcional)</Label>
              <Select value={quoteId} onValueChange={setQuoteId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_QUOTE}>Sin presupuesto</SelectItem>
                  {quotes.map((q) => (
                    <SelectItem key={q.id} value={q.id}>
                      {q.number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
