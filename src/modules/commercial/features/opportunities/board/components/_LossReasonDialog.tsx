'use client';

import { useState } from 'react';

import type { CrmLossReason } from '@/generated/prisma/enums';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Textarea } from '@/shared/components/ui/textarea';
import { lossReasonLabels } from '@/shared/utils/mappers';

interface Props {
  title?: string;
  confirmLabel?: string;
  description?: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: (reason: CrmLossReason, note: string) => void;
}

/** Pide el motivo al marcar una oportunidad como perdida o descartar un lead. Cancelar no cambia nada. */
export function _LossReasonDialog({
  title = '¿Por qué se perdió?',
  description = 'El motivo queda registrado en el historial de la empresa.',
  confirmLabel = 'Marcar como perdida',
  pending = false,
  onCancel,
  onConfirm,
}: Props) {
  const [reason, setReason] = useState<CrmLossReason | ''>('');
  const [note, setNote] = useState('');
  const needsNote = reason === 'OTHER';
  const canSubmit = reason !== '' && (!needsNote || note.trim().length > 0);

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Motivo</Label>
            <Select value={reason} onValueChange={(v) => setReason(v as CrmLossReason)}>
              <SelectTrigger>
                <SelectValue placeholder="Elegí un motivo" />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(lossReasonLabels) as CrmLossReason[]).map((r) => (
                  <SelectItem key={r} value={r}>
                    {lossReasonLabels[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{needsNote ? 'Contanos el motivo' : 'Nota (opcional)'}</Label>
            <Textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" disabled={!canSubmit || pending} onClick={() => reason && onConfirm(reason, note)}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
