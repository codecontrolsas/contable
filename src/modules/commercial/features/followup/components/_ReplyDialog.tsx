'use client';

import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { registerEmailReply } from '../email-actions.server';
import type { EmailItem } from '../types';
import { useFollowupAction } from './useFollowupAction';

interface Props {
  email: EmailItem;
  onClose: () => void;
}

export function _ReplyDialog({ email, onClose }: Props) {
  const run = useFollowupAction();
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    const ok = await run(() => registerEmailReply(email.id, summary.trim() || null), 'Respuesta registrada');
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar respuesta</DialogTitle>
          <DialogDescription>{email.subject}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reply-summary">¿Qué respondieron? (opcional)</Label>
          <Textarea id="reply-summary" rows={4} maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} />
          <p className="text-xs text-muted-foreground">El seguimiento pendiente de este correo se da por cumplido.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={saving}>
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
