'use client';

import { SlidersHorizontal } from 'lucide-react';
import {
  INDICATORS,
  INDICATOR_BLOCK_LABELS,
  INDICATOR_IDS,
  type IndicatorBlock,
  type IndicatorId,
} from '@/shared/lib/followup/report-rules';
import { Button } from '@/shared/components/ui/button';
import { Checkbox } from '@/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog';

const BLOCKS = Object.keys(INDICATOR_BLOCK_LABELS) as IndicatorBlock[];

type Props = {
  selected: IndicatorId[];
  onChange: (indicators: IndicatorId[]) => void;
  onReset: () => void;
};

export function _IndicatorPickerDialog({ selected, onChange, onReset }: Props) {
  const toggle = (id: IndicatorId, checked: boolean) => {
    const next = checked ? [...selected, id] : selected.filter((current) => current !== id);
    // Se guarda en el orden del catálogo para que las tarjetas no cambien de lugar.
    onChange(INDICATOR_IDS.filter((candidate) => next.includes(candidate)));
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full sm:w-auto">
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Elegir indicadores
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Elegir indicadores</DialogTitle>
          <DialogDescription>Marcá los que querés ver. Se guarda en este navegador para tu empresa.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {BLOCKS.map((block) => (
            <div key={block} className="space-y-2">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {INDICATOR_BLOCK_LABELS[block]}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {INDICATOR_IDS.filter((id) => INDICATORS[id].block === block).map((id) => (
                  <label key={id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox
                      checked={selected.includes(id)}
                      disabled={selected.length === 1 && selected.includes(id)}
                      onCheckedChange={(checked) => toggle(id, checked === true)}
                    />
                    {INDICATORS[id].label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onReset}>
            Restablecer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
