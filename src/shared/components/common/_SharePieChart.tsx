'use client';

import { useMemo } from 'react';
import { Cell, Pie, PieChart } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/shared/components/ui/chart';
import { formatCurrency, formatPercentage } from '@/shared/utils/formatters';
import { buildPieSlices, type ShareItem } from '@/shared/utils/share';

// Este orden separa los colores que se confunden con daltonismo (verde/ámbar y verde/rojo).
const SLICE_COLORS = [
  'var(--chart-1)',
  'var(--chart-3)',
  'var(--chart-5)',
  'var(--chart-4)',
  'var(--chart-2)',
];
const LAST_SLICE_COLOR = 'var(--muted-foreground)';

interface SharePieChartProps {
  items: ShareItem[];
  /** Plural de lo que se agrupa en "Otros": "clientes", "proveedores" */
  entityLabel: string;
  emptyMessage: string;
}

export function _SharePieChart({ items, entityLabel, emptyMessage }: SharePieChartProps) {
  const slices = useMemo(
    () =>
      buildPieSlices(items, SLICE_COLORS.length).map((slice, index) => ({
        ...slice,
        name: slice.groupedCount > 0 ? `${slice.name} (${slice.groupedCount} ${entityLabel})` : slice.name,
        fill: SLICE_COLORS[index] ?? LAST_SLICE_COLOR,
      })),
    [items, entityLabel]
  );

  const hasNegatives = items.some((item) => item.total < 0);

  if (slices.length === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-4 @md:flex-row @md:gap-6">
        <ChartContainer config={{}} className="aspect-square h-[200px] shrink-0">
          <PieChart>
            <ChartTooltip
              content={
                <ChartTooltipContent
                  hideLabel
                  formatter={(value, name, item) => (
                    <div className="grid gap-0.5">
                      <span className="font-medium">{name}</span>
                      <span className="text-muted-foreground">
                        {formatPercentage(item.payload.share)} · {formatCurrency(Number(value))}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <Pie
              data={slices}
              dataKey="total"
              nameKey="name"
              startAngle={90}
              endAngle={-270}
              outerRadius="100%"
              stroke="var(--card)"
              strokeWidth={slices.length > 1 ? 2 : 0}
              isAnimationActive={false}
            >
              {slices.map((slice, index) => (
                <Cell key={index} fill={slice.fill} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>

        <ul className="w-full min-w-0 max-w-xl flex-1 space-y-2 text-sm">
          {slices.map((slice, index) => (
            <li key={index} className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-[2px]"
                style={{ backgroundColor: slice.fill }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate" title={slice.name}>
                  {slice.name}
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {formatCurrency(slice.total)}
                </p>
              </div>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatPercentage(slice.share)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {hasNegatives && (
        <p className="mt-4 text-xs text-muted-foreground">
          No se incluyen {entityLabel} con más notas de crédito que facturas en el período.
        </p>
      )}
    </div>
  );
}
