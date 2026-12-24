'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/shared/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { getOpportunityOwnerOptions } from '../../queries.server';
import type { OwnerOption } from '../../types';

interface Props {
  value: OwnerOption | null;
  onChange: (owner: OwnerOption) => void;
}

const kindLabel = (kind: OwnerOption['kind']) => (kind === 'lead' ? 'Lead' : 'Cliente');

/** Buscador de lead o cliente para una oportunidad nueva. */
export function _OwnerPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 300);
  const { data: options = [], isFetching } = useQuery({
    queryKey: ['opportunity-owner-options', debounced],
    queryFn: () => getOpportunityOwnerOptions(debounced),
    enabled: open,
    staleTime: 30_000,
  });

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
          <span className="truncate">{value ? value.name : 'Elegí un lead o cliente'}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Buscar por nombre…" value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>{isFetching ? 'Buscando…' : 'No se encontraron leads ni clientes.'}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={`${option.kind}-${option.id}`}
                  value={`${option.kind}-${option.id}`}
                  onSelect={() => {
                    onChange(option);
                    setOpen(false);
                  }}
                >
                  <Check className={value?.id === option.id && value.kind === option.kind ? 'mr-2 h-4 w-4' : 'mr-2 h-4 w-4 opacity-0'} />
                  <span className="flex-1 truncate">{option.name}</span>
                  <Badge variant="secondary">{kindLabel(option.kind)}</Badge>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
