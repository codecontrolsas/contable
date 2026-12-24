'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import moment from 'moment';
import {
  INDICATORS,
  INDICATOR_BLOCK_LABELS,
  type IndicatorBlock,
  type IndicatorId,
  type Period,
  type PeriodPreset,
} from '@/shared/lib/followup/report-rules';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { getCrmReport } from '../queries.server';
import { useReportPreferences } from '../useReportPreferences';
import { _IndicatorCard } from './_IndicatorCard';
import { _IndicatorDetailSheet } from './_IndicatorDetailSheet';
import { _IndicatorPickerDialog } from './_IndicatorPickerDialog';
import { _PeriodPicker, PRESET_LABELS } from './_PeriodPicker';

const BLOCKS = Object.keys(INDICATOR_BLOCK_LABELS) as IndicatorBlock[];
const COMPARISON_LABEL: Record<PeriodPreset, string> = {
  this_month: 'vs mes anterior',
  last_month: 'vs mes anterior',
  this_quarter: 'vs trimestre anterior',
  this_year: 'vs año anterior',
  range: 'vs rango anterior',
};

const isDay = (key: string) => moment(key, 'YYYY-MM-DD', true).isValid();

export function _ReportsView({ companyId }: { companyId: string }) {
  const { preferences, setIndicators, resetDefaults } = useReportPreferences(companyId);
  const [preset, setPreset] = useState<PeriodPreset>('this_month');
  const [rangeDraft, setRangeDraft] = useState<Period>({ from: '', to: '' });
  const [openId, setOpenId] = useState<IndicatorId | null>(null);

  const rangeValid = isDay(rangeDraft.from) && isDay(rangeDraft.to) && rangeDraft.from <= rangeDraft.to;
  const range = preset === 'range' && rangeValid ? rangeDraft : undefined;
  const ready = preset !== 'range' || rangeValid;

  const { data, isLoading, isError } = useQuery({
    queryKey: ['crm-report', preset, range, preferences.indicators],
    queryFn: () => getCrmReport({ preset, range, indicators: preferences.indicators }),
    enabled: ready,
  });

  const valuesByBlock = (block: IndicatorBlock) =>
    (data?.values ?? []).filter((value) => INDICATORS[value.id].block === block);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <_PeriodPicker preset={preset} range={rangeDraft} onPresetChange={setPreset} onRangeChange={setRangeDraft} />
          <span className="text-sm text-muted-foreground">{COMPARISON_LABEL[preset]}</span>
        </div>
        <_IndicatorPickerDialog selected={preferences.indicators} onChange={setIndicators} onReset={resetDefaults} />
      </div>

      {preset === 'range' && !rangeValid && (
        <p className="text-sm text-muted-foreground">Elegí las fechas desde y hasta (hasta no puede ser anterior a desde).</p>
      )}
      {ready && data && (
        <p className="text-sm text-muted-foreground">
          {PRESET_LABELS[preset]}: {moment(data.period.from).format('DD/MM/YYYY')} – {moment(data.period.to).format('DD/MM/YYYY')}
        </p>
      )}
      {isError && <p className="text-sm text-destructive">No se pudo cargar el reporte.</p>}
      {ready && isLoading && <Skeleton className="h-48 w-full" />}

      {BLOCKS.map((block) => {
        const values = valuesByBlock(block);
        if (values.length === 0) return null;
        return (
          <section key={block} className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {INDICATOR_BLOCK_LABELS[block]}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {values.map((value) => (
                <_IndicatorCard key={value.id} value={value} onOpen={() => setOpenId(value.id)} />
              ))}
            </div>
          </section>
        );
      })}

      <_IndicatorDetailSheet indicatorId={openId} preset={preset} range={range} onClose={() => setOpenId(null)} />
    </div>
  );
}
