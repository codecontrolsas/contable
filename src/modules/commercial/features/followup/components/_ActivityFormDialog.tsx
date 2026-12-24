'use client';

import moment from 'moment';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Textarea } from '@/shared/components/ui/textarea';
import { cn } from '@/shared/lib/utils';
import { FOLLOWUP_SUGGESTED_DAYS, addDaysKey, todayKey } from '@/shared/lib/followup';
import { crmActivityTypeLabels, crmCommitmentPartyLabels } from '@/shared/utils/mappers';
import type { CrmCommitmentParty } from '@/generated/prisma/enums';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createActivity, updateActivity } from '../activity-actions.server';
import type { ActivityItem } from '../types';
import { activityInputSchema, type ActivityInput } from '../validators';
import { MANUAL_ACTIVITY_TYPES, activityIcons } from './activity-icons';
import { _ContactSelect } from './_ContactSelect';
import { useFollowupAction } from './useFollowupAction';

const LOCAL_FORMAT = 'YYYY-MM-DDTHH:mm';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
  activity: ActivityItem | null;
  onClose: () => void;
}

export function _ActivityFormDialog({ target, contacts, activity, onClose }: Props) {
  const run = useFollowupAction();
  const [type, setType] = useState<ActivityInput['type']>(activity && activity.type !== 'SYSTEM' ? activity.type : 'CALL');
  const [occurredAt, setOccurredAt] = useState(moment(activity?.occurredAt).format(LOCAL_FORMAT));
  const [contactId, setContactId] = useState(activity?.contactId ?? undefined);
  const [summary, setSummary] = useState(activity?.summary ?? '');
  const [agreements, setAgreements] = useState(activity?.agreements ?? '');
  const [withCommitment, setWithCommitment] = useState(false);
  const [cDescription, setCDescription] = useState('');
  const [cParty, setCParty] = useState<CrmCommitmentParty>('US');
  const [cDue, setCDue] = useState(addDaysKey(todayKey(), FOLLOWUP_SUGGESTED_DAYS));
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const parsed = activityInputSchema.safeParse({
      type,
      occurredAt: moment(occurredAt).toISOString(),
      summary,
      agreements: agreements || undefined,
      contactId,
      commitment: withCommitment && !activity ? { description: cDescription, party: cParty, dueDate: cDue } : undefined,
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? 'Revisá los datos');
    setSaving(true);
    const ok = await run(
      () => (activity ? updateActivity(activity.id, parsed.data) : createActivity(target, parsed.data)),
      activity ? 'Actividad actualizada' : 'Actividad registrada'
    );
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{activity ? 'Editar actividad' : 'Registrar actividad'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {MANUAL_ACTIVITY_TYPES.map((t) => {
              const Icon = activityIcons[t];
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-md border p-2 text-xs transition-colors',
                    type === t ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {crmActivityTypeLabels[t]}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="activity-date">Fecha y hora</Label>
              <Input id="activity-date" type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Contacto</Label>
              <_ContactSelect contacts={contacts} value={contactId} onChange={setContactId} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="activity-summary">Resumen</Label>
            <Input id="activity-summary" maxLength={200} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="activity-agreements">En qué quedamos</Label>
            <Textarea id="activity-agreements" rows={3} value={agreements} onChange={(e) => setAgreements(e.target.value)} />
          </div>
          {!activity && (
            <div className="space-y-3 rounded-md border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={withCommitment} onChange={(e) => setWithCommitment(e.target.checked)} />
                Agregar compromiso
              </label>
              {withCommitment && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    className="sm:col-span-2"
                    placeholder="Descripción del compromiso"
                    maxLength={200}
                    value={cDescription}
                    onChange={(e) => setCDescription(e.target.value)}
                  />
                  <Select value={cParty} onValueChange={(v) => setCParty(v as CrmCommitmentParty)}>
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
                  <Input type="date" value={cDue} onChange={(e) => setCDue(e.target.value)} />
                </div>
              )}
            </div>
          )}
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
