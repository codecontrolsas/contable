'use client';

import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { addDaysKey } from '@/shared/lib/followup';

interface Props {
  name: string;
  /** Vencimiento actual, 'YYYY-MM-DD': el nuevo debe ser posterior. */
  endDate: string;
  onSubmit: (endDate: string) => Promise<boolean>;
  onClose: () => void;
}

/** Pide el nuevo vencimiento para reactivar un abono no renovado o dado de baja. */
export function _ReactivateDialog({ name, endDate, onSubmit, onClose }: Props) {
  const [value, setValue] = useState(addDaysKey(endDate, 365));
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    const ok = await onSubmit(value);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Reactivar abono</DialogTitle>
          <DialogDescription>Indicá hasta cuándo vale &quot;{name}&quot; a partir de ahora.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="reactivate-end">Nuevo vencimiento</Label>
          <Input id="reactivate-end" type="date" value={value} min={addDaysKey(endDate, 1)} onChange={(e) => setValue(e.target.value)} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={saving || !value} onClick={submit}>
            {saving ? 'Reactivando…' : 'Reactivar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
