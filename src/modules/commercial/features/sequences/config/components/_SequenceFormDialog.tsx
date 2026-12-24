'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Switch } from '@/shared/components/ui/switch';
import { useFollowupAction } from '@/modules/commercial/features/followup/components/useFollowupAction';
import { sequenceTriggerLabels } from '@/shared/utils/mappers';
import { createSequence, updateSequence } from '../../actions.server';
import type { SequenceListItem } from '../../types';
import { sequenceInputSchema, type SequenceInput } from '../../validators';
import { _SequenceStepsEditor } from './_SequenceStepsEditor';

interface Props {
  /** null = nueva secuencia */
  sequence: SequenceListItem | null;
  onClose: () => void;
}

const emptyForm: SequenceInput = {
  name: '',
  trigger: 'MANUAL',
  autoStart: false,
  isActive: true,
  steps: [{ action: 'CALL', description: '', offsetDays: 0 }],
};

export function _SequenceFormDialog({ sequence, onClose }: Props) {
  const run = useFollowupAction();
  const [saving, setSaving] = useState(false);
  const {
    register, handleSubmit, control, watch, setValue,
    formState: { errors },
  } = useForm<SequenceInput>({
    resolver: zodResolver(sequenceInputSchema),
    defaultValues: sequence
      ? { name: sequence.name, trigger: sequence.trigger, autoStart: sequence.autoStart, isActive: sequence.isActive, steps: sequence.steps }
      : emptyForm,
  });
  const trigger = watch('trigger');
  const isManual = trigger === 'MANUAL';

  const onSubmit = async (data: SequenceInput) => {
    setSaving(true);
    const ok = await run(
      () => (sequence ? updateSequence(sequence.id, data) : createSequence(data)),
      sequence ? 'Secuencia actualizada' : 'Secuencia creada'
    );
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="sequence-form-dialog">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{sequence ? 'Editar secuencia' : 'Nueva secuencia'}</DialogTitle>
            <DialogDescription>
              Al cumplir un paso se crea el siguiente. Las secuencias en curso siguen con los pasos que definas acá.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sequence-name">Nombre *</Label>
              <Input id="sequence-name" {...register('name')} placeholder="Ej: Presupuesto enviado" />
              {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Disparador *</Label>
              <Controller
                control={control}
                name="trigger"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      if (value === 'MANUAL') setValue('autoStart', false);
                    }}
                  >
                    <SelectTrigger aria-label="Disparador">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(sequenceTriggerLabels).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6">
            <Controller
              control={control}
              name="autoStart"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch id="sequence-auto" checked={field.value} disabled={isManual} onCheckedChange={field.onChange} />
                  <Label htmlFor="sequence-auto">
                    Arranca sola{isManual && ' (no aplica al disparador Manual)'}
                  </Label>
                </div>
              )}
            />
            <Controller
              control={control}
              name="isActive"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch id="sequence-active" checked={field.value} onCheckedChange={field.onChange} />
                  <Label htmlFor="sequence-active">Activa</Label>
                </div>
              )}
            />
          </div>

          <_SequenceStepsEditor control={control} register={register} errors={errors} trigger={trigger} />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
