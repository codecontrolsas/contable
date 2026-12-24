'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { FOLLOWUP_SUGGESTED_DAYS, addDaysKey, todayKey } from '@/shared/lib/followup';
import { crmCommitmentPartyLabels } from '@/shared/utils/mappers';
import type { CrmCommitmentParty } from '@/generated/prisma/enums';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createCommitment, updateCommitment } from '../commitment-actions.server';
import type { CommitmentItem } from '../types';
import { commitmentInputSchema } from '../validators';
import { _ContactSelect } from './_ContactSelect';
import { useFollowupAction } from './useFollowupAction';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
  commitment: CommitmentItem | null;
  /** Parte preseleccionada al crear. */
  defaultParty?: CrmCommitmentParty;
  onClose: () => void;
}

export function _CommitmentFormDialog({ target, contacts, commitment, defaultParty = 'US', onClose }: Props) {
  const run = useFollowupAction();
  const [description, setDescription] = useState(commitment?.description ?? '');
  const [party, setParty] = useState<CrmCommitmentParty>(commitment?.party ?? defaultParty);
  const [dueDate, setDueDate] = useState(commitment?.dueDate ?? addDaysKey(todayKey(), FOLLOWUP_SUGGESTED_DAYS));
  const [contactId, setContactId] = useState(commitment?.contactId ?? undefined);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const parsed = commitmentInputSchema.safeParse({ description, party, dueDate, contactId });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? 'Revisá los datos');
    setSaving(true);
    const ok = await run(
      () => (commitment ? updateCommitment(commitment.id, parsed.data) : createCommitment(target, parsed.data)),
      commitment ? 'Compromiso actualizado' : 'Compromiso creado'
    );
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{commitment ? 'Editar compromiso' : 'Nuevo compromiso'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="commitment-description">Descripción</Label>
            <Input id="commitment-description" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Quién se compromete</Label>
              <Select value={party} onValueChange={(v) => setParty(v as CrmCommitmentParty)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['US', 'THEM'] as const).map((p) => (
                    <SelectItem key={p} value={p}>
                      {crmCommitmentPartyLabels[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="commitment-due">Fecha</Label>
              <Input id="commitment-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Contacto</Label>
            <_ContactSelect contacts={contacts} value={contactId} onChange={setContactId} />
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
