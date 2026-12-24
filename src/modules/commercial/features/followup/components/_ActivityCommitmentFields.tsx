'use client';

import { useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';

import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { FOLLOWUP_SUGGESTED_DAYS, addDaysKey, todayKey } from '@/shared/lib/followup';
import { crmCommitmentPartyLabels } from '@/shared/utils/mappers';
import type { ActivityInput } from '../validators';

/** Bloque opcional "Agregar compromiso" del formulario de actividad. */
export function _ActivityCommitmentFields({ form }: { form: UseFormReturn<ActivityInput> }) {
  const [enabled, setEnabled] = useState(false);

  const toggle = (checked: boolean) => {
    setEnabled(checked);
    form.setValue(
      'commitment',
      checked ? { description: '', party: 'US', dueDate: addDaysKey(todayKey(), FOLLOWUP_SUGGESTED_DAYS) } : undefined
    );
    form.clearErrors('commitment');
  };

  return (
    <div className="space-y-3 rounded-md border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={enabled} onChange={(e) => toggle(e.target.checked)} />
        Agregar compromiso
      </label>
      {enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="commitment.description"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormControl>
                  <Input placeholder="Descripción del compromiso" maxLength={200} {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="commitment.party"
            render={({ field }) => (
              <FormItem>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {(['US', 'THEM'] as const).map((p) => (
                      <SelectItem key={p} value={p}>
                        {crmCommitmentPartyLabels[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="commitment.dueDate"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="sr-only">Fecha del compromiso</FormLabel>
                <FormControl>
                  <Input type="date" {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      )}
    </div>
  );
}
