'use client';

import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/shared/components/ui/command';

export interface DocumentSearchOption {
  id: string;
  /** Línea principal (ej: número de comprobante) */
  title: string;
  /** Texto a continuación del título (ej: descripción del gasto) */
  titleDetail?: string;
  /** Línea secundaria en gris (ej: fecha, categoría, pendiente) */
  subtitle: string;
  /** Textos por los que se puede buscar */
  keywords: string[];
}

interface Props {
  options: DocumentSearchOption[];
  selectedIds: string[];
  onSelect: (id: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  testId?: string;
}

/**
 * Selector con búsqueda por texto para agregar documentos (facturas o gastos)
 * a una orden de pago.
 */
export function _DocumentSearchSelect({
  options,
  selectedIds,
  onSelect,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  testId,
}: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal text-muted-foreground"
          data-testid={testId}
        >
          {placeholder}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.id}
                  value={option.id}
                  keywords={option.keywords}
                  onSelect={() => {
                    onSelect(option.id);
                    setOpen(false);
                  }}
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">
                      <span className="font-medium">{option.title}</span>
                      {option.titleDetail ? ` — ${option.titleDetail}` : ''}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{option.subtitle}</span>
                  </div>
                  {selectedIds.includes(option.id) && <Check className="ml-2 h-4 w-4 shrink-0" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
