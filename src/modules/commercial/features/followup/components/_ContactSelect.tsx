'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import type { EntityContact } from '@/modules/commercial/features/contacts/entity';

const NONE = 'none';

interface Props {
  contacts: EntityContact[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  placeholder?: string;
}

/** Selector opcional de contacto de la empresa. */
export function _ContactSelect({ contacts, value, onChange, placeholder = 'Sin contacto' }: Props) {
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? undefined : v)}>
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{placeholder}</SelectItem>
        {contacts.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.firstName} {c.lastName}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
