'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { INDICATORS, type IndicatorId, type Period, type PeriodPreset } from '@/shared/lib/followup/report-rules';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/shared/components/ui/sheet';
import { getIndicatorDetail } from '../queries.server';
import { _TrendBars } from './_TrendBars';

type Props = {
  indicatorId: IndicatorId | null;
  preset: PeriodPreset;
  range: Period | undefined;
  onClose: () => void;
};

export function _IndicatorDetailSheet({ indicatorId, preset, range, onClose }: Props) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['crm-report-detail', indicatorId, preset, range],
    queryFn: () => getIndicatorDetail(indicatorId as IndicatorId, { preset, range }),
    enabled: indicatorId !== null,
  });

  return (
    <Sheet open={indicatorId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{indicatorId ? INDICATORS[indicatorId].label : ''}</SheetTitle>
          <SheetDescription>Los registros que componen este número.</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-4 pb-6">
          {isLoading && <Skeleton className="h-40 w-full" />}
          {isError && <p className="text-sm text-destructive">No se pudo cargar el detalle.</p>}
          {data?.trend && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Últimos 6 meses</h3>
              <_TrendBars trend={data.trend} />
            </div>
          )}
          {data && (
            <ul className="divide-y rounded-md border">
              {data.rows.length === 0 && <li className="p-3 text-sm text-muted-foreground">Sin registros.</li>}
              {data.rows.map((row, i) => {
                const content = (
                  <div className="flex items-start justify-between gap-3 p-3 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{row.label}</div>
                      {row.sublabel && <div className="truncate text-xs text-muted-foreground">{row.sublabel}</div>}
                    </div>
                    {row.value && <span className="shrink-0 font-medium">{row.value}</span>}
                  </div>
                );
                return (
                  <li key={`${row.label}-${i}`}>
                    {row.href ? (
                      <Link href={row.href} className="block hover:bg-accent">
                        {content}
                      </Link>
                    ) : (
                      content
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
