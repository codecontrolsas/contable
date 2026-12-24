'use client';

import moment from 'moment';
import 'moment/locale/es';

/** Tendencia por mes: barras de alto proporcional al máximo. */
export function _TrendBars({ trend }: { trend: { month: string; count: number }[] }) {
  const max = Math.max(1, ...trend.map((t) => t.count));

  return (
    <div className="flex h-40 items-end gap-2" role="img" aria-label="Tendencia de los últimos meses">
      {trend.map((t) => (
        <div key={t.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
          <span className="text-xs font-medium">{t.count}</span>
          <div
            className="w-full rounded-t bg-primary"
            style={{ height: `${(t.count / max) * 100}%`, minHeight: t.count > 0 ? 4 : 1 }}
          />
          <span className="text-xs capitalize text-muted-foreground">
            {moment(t.month, 'YYYY-MM').locale('es').format('MMM YY')}
          </span>
        </div>
      ))}
    </div>
  );
}
