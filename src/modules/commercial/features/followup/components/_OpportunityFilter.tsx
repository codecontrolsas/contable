'use client';

import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';

export const ALL_OPPORTUNITIES = 'all';

interface Props {
  opportunities: { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
}

/** Selector "Todas / <oportunidad>" que filtra el historial de la ficha. */
export function _OpportunityFilter({ opportunities, value, onChange }: Props) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="timeline-opportunity" className="text-xs font-normal text-muted-foreground">
        Oportunidad
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="timeline-opportunity" size="sm" className="w-full max-w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_OPPORTUNITIES}>Todas</SelectItem>
          {opportunities.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
