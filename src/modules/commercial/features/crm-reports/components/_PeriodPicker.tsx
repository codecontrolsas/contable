'use client';

import type { Period, PeriodPreset } from '@/shared/lib/followup/report-rules';
import { Input } from '@/shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';

export const PRESET_LABELS: Record<PeriodPreset, string> = {
  this_month: 'Este mes',
  last_month: 'Mes anterior',
  this_quarter: 'Este trimestre',
  this_year: 'Este año',
  range: 'Rango',
};

type Props = {
  preset: PeriodPreset;
  range: Period;
  onPresetChange: (preset: PeriodPreset) => void;
  onRangeChange: (range: Period) => void;
};

export function _PeriodPicker({ preset, range, onPresetChange, onRangeChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={preset} onValueChange={(value) => onPresetChange(value as PeriodPreset)}>
        <SelectTrigger className="w-full sm:w-48" aria-label="Período">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(PRESET_LABELS) as PeriodPreset[]).map((key) => (
            <SelectItem key={key} value={key}>
              {PRESET_LABELS[key]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {preset === 'range' && (
        <>
          <Input
            type="date"
            aria-label="Desde"
            className="w-full sm:w-40"
            value={range.from}
            max={range.to || undefined}
            onChange={(e) => onRangeChange({ ...range, from: e.target.value })}
          />
          <Input
            type="date"
            aria-label="Hasta"
            className="w-full sm:w-40"
            value={range.to}
            min={range.from || undefined}
            onChange={(e) => onRangeChange({ ...range, to: e.target.value })}
          />
        </>
      )}
    </div>
  );
}
