'use client';

import { INDICATORS } from '@/shared/lib/followup/report-rules';
import { formatCurrency } from '@/shared/utils/formatters';
import { cn } from '@/shared/lib/utils';
import { deltaLabel, deltaTone, formatAverage, formatBreakdown, formatPercentValue } from '../indicator-format';
import type { IndicatorValue } from '../types';

function Value({ value }: { value: IndicatorValue }) {
  const def = INDICATORS[value.id];
  if (def.value === 'money') {
    const money = value.money ?? [];
    if (money.length === 0) return <span className="text-2xl font-bold">—</span>;
    return (
      <div className="space-y-0.5">
        {money.map((m) => (
          <div key={m.currency} className="text-xl font-bold">
            {formatCurrency(m.amount, m.currency)}
          </div>
        ))}
      </div>
    );
  }
  if (def.value === 'breakdown') {
    return (
      <div className="space-y-0.5">
        {formatBreakdown(value.breakdown).map((line) => (
          <div key={line} className="text-sm font-semibold">
            {line}
          </div>
        ))}
      </div>
    );
  }
  const text =
    def.value === 'average'
      ? formatAverage(value.average)
      : def.value === 'percent'
        ? formatPercentValue(value.percent)
        : String(value.count ?? 0);
  return <span className="text-2xl font-bold">{text}</span>;
}

export function _IndicatorCard({ value, onOpen }: { value: IndicatorValue; onOpen: () => void }) {
  const def = INDICATORS[value.id];
  const delta = def.kind === 'period' ? deltaLabel(value, value.previous) : null;

  const tone = delta ? deltaTone(value.id, delta) : 'neutral';

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="text-sm text-muted-foreground">{def.label}</span>
      <div className="flex items-baseline justify-between gap-2">
        <Value value={value} />
        {delta && (
          <span
            className={cn(
              'text-sm font-medium',
              tone === 'good' && 'text-green-600',
              tone === 'bad' && 'text-red-600',
              tone === 'neutral' && 'text-muted-foreground'
            )}
            title="Variación contra el período anterior"
          >
            {delta}
          </span>
        )}
      </div>
    </button>
  );
}
