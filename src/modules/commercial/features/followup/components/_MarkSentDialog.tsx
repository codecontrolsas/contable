'use client';

import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { FOLLOWUP_SUGGESTED_DAYS, addDaysKey, todayKey } from '@/shared/lib/followup';
import { markEmailSent } from '../email-actions.server';
import type { EmailItem } from '../types';
import { useFollowupAction } from './useFollowupAction';

interface Props {
  email: EmailItem;
  onClose: () => void;
}

export function _MarkSentDialog({ email, onClose }: Props) {
  const run = useFollowupAction();
  const [date, setDate] = useState(addDaysKey(todayKey(), FOLLOWUP_SUGGESTED_DAYS));
  const [saving, setSaving] = useState(false);

  const confirm = async (followUp: string | null) => {
    setSaving(true);
    const ok = await run(() => markEmailSent(email.id, followUp), 'Correo marcado como enviado');
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Marcar como enviado</DialogTitle>
          <DialogDescription>{email.subject}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="followup-date">¿Cuándo hago seguimiento?</Label>
          <Input id="followup-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={saving} onClick={() => confirm(null)}>
            Sin seguimiento
          </Button>
          <Button disabled={saving || !date} onClick={() => confirm(date)}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
