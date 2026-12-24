'use client';

import { FormControl, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import type { OpportunityOption } from '@/modules/commercial/shared/followup/default-opportunity';

const NONE = 'none';

interface Props {
  opportunities: OpportunityOption[];
  /** '' o vacío = sin oportunidad */
  value: string | null | undefined;
  onChange: (id: string) => void;
}

/** Campo opcional "Oportunidad" de los diálogos de seguimiento. No se muestra si la empresa no tiene opciones. */
export function _OpportunitySelect({ opportunities, value, onChange }: Props) {
  if (opportunities.length === 0) return null;
  const current = value || NONE;
  const known = current === NONE || opportunities.some((o) => o.id === current);

  return (
    <FormItem>
      <FormLabel>Oportunidad (opcional)</FormLabel>
      <Select value={current} onValueChange={(v) => onChange(v === NONE ? '' : v)}>
        <FormControl>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
        </FormControl>
        <SelectContent>
          <SelectItem value={NONE}>Sin oportunidad</SelectItem>
          {!known && <SelectItem value={current}>Oportunidad actual</SelectItem>}
          {opportunities.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FormMessage />
    </FormItem>
  );
}
