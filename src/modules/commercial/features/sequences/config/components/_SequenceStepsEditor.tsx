'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { sequenceActionLabels } from '@/shared/utils/mappers';
import type { CrmSequenceTrigger } from '@/generated/prisma/enums';
import { SEQUENCE_MAX_STEPS, type SequenceInput } from '../../validators';

interface Props {
  control: Control<SequenceInput>;
  register: UseFormRegister<SequenceInput>;
  errors: FieldErrors<SequenceInput>;
  trigger: CrmSequenceTrigger;
}

/** Pasos de la secuencia: se pueden agregar, quitar y subir/bajar. */
export function _SequenceStepsEditor({ control, register, errors, trigger }: Props) {
  const { fields, append, remove, move } = useFieldArray({ control, name: 'steps' });
  const daysLabel = trigger === 'RENEWAL' ? 'Días antes del vencimiento' : 'Días desde el paso anterior';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label>Pasos *</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={fields.length >= SEQUENCE_MAX_STEPS}
          onClick={() => append({ action: 'CALL', description: '', offsetDays: 0 })}
        >
          <Plus className="mr-1 h-4 w-4" />
          Agregar paso
        </Button>
      </div>
      {fields.map((field, index) => {
        const stepErrors = errors.steps?.[index];
        return (
          <div key={field.id} className="space-y-2 rounded-md border p-3" data-testid="sequence-step">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Paso {index + 1}</span>
              <div className="flex">
                <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Subir paso" disabled={index === 0} onClick={() => move(index, index - 1)}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Bajar paso" disabled={index === fields.length - 1} onClick={() => move(index, index + 1)}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Quitar paso" disabled={fields.length === 1} onClick={() => remove(index)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-[160px_1fr_150px]">
              <div className="space-y-1">
                <Label className="text-xs">Acción</Label>
                <Controller
                  control={control}
                  name={`steps.${index}.action`}
                  render={({ field: f }) => (
                    <Select value={f.value} onValueChange={f.onChange}>
                      <SelectTrigger aria-label="Acción del paso">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(sequenceActionLabels).map(([value, label]) => (
                          <SelectItem key={value} value={value}>{label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Descripción</Label>
                <Input {...register(`steps.${index}.description`)} placeholder="Ej: Confirmar que recibió el presupuesto" />
                {stepErrors?.description && <p className="text-xs text-destructive">{stepErrors.description.message}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{daysLabel}</Label>
                <Input type="number" min={0} max={365} {...register(`steps.${index}.offsetDays`, { valueAsNumber: true })} />
                {stepErrors?.offsetDays && <p className="text-xs text-destructive">{stepErrors.offsetDays.message}</p>}
              </div>
            </div>
          </div>
        );
      })}
      {errors.steps?.root && <p className="text-sm text-destructive">{errors.steps.root.message}</p>}
      {errors.steps?.message && <p className="text-sm text-destructive">{errors.steps.message}</p>}
    </div>
  );
}
