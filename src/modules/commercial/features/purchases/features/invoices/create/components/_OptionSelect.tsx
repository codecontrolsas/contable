'use client';

import { FormControl } from '@/shared/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';

interface OptionSelectProps {
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}

/** Selector de opciones fijas para usar dentro de un FormItem. */
export function _OptionSelect({ value, options, onChange }: OptionSelectProps) {
  return (
    <Select value={value} onValueChange={onChange}>
      <FormControl>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Selecciona" />
        </SelectTrigger>
      </FormControl>
      <SelectContent>
        {options.map(([option, label]) => (
          <SelectItem key={option} value={option}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
