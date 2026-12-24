'use client';

import { CalendarClock } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { Input } from '@/shared/components/ui/input';
import { addDaysKey, todayKey } from '@/shared/lib/followup';

const OPTIONS = [
  { label: '+1 día', days: 1 },
  { label: '+3 días', days: 3 },
  { label: '+1 semana', days: 7 },
] as const;

interface Props {
  dueDate: string;
  onPostpone: (dueDate: string) => void;
}

/** Posponer un compromiso: los atajos suman días a la fecha más tardía entre hoy y el vencimiento. */
export function _PostponeMenu({ dueDate, onPostpone }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [custom, setCustom] = useState(dueDate);
  const base = dueDate > todayKey() ? dueDate : todayKey();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Posponer">
            <CalendarClock className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {OPTIONS.map((o) => (
            <DropdownMenuItem key={o.days} onClick={() => onPostpone(addDaysKey(base, o.days))}>
              {o.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onClick={() => setPickerOpen(true)}>Elegir fecha</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Posponer hasta</DialogTitle>
          </DialogHeader>
          <Input type="date" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPickerOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!custom}
              onClick={() => {
                setPickerOpen(false);
                onPostpone(custom);
              }}
            >
              Posponer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
