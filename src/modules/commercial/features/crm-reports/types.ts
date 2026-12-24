import type { Currency } from '@/generated/prisma/enums';
import type { IndicatorId, Period, PeriodPreset } from '@/shared/lib/followup/report-rules';

export type ReportRequest = { preset: PeriodPreset; range?: Period; indicators: IndicatorId[] };

/** Lo que vale un indicador en un período; los campos que aplican dependen del tipo de indicador. */
export type IndicatorMeasure = {
  count?: number;
  average?: number | null;
  /** 0–100, un decimal */
  percent?: number | null;
  money?: { currency: Currency; amount: number }[];
  breakdown?: { label: string; count: number }[];
};

export type IndicatorValue = IndicatorMeasure & {
  id: IndicatorId;
  /** Mismo indicador en el período anterior; null en los de foto de hoy */
  previous?: IndicatorMeasure | null;
};

export type CrmReport = { period: Period; previous: Period; values: IndicatorValue[] };

export type DetailRow = { label: string; sublabel?: string; href: string | null; value?: string };

export type IndicatorDetail = {
  rows: DetailRow[];
  /** Últimos meses ('YYYY-MM') con la cantidad de registros de cada uno; null en los de foto de hoy */
  trend: { month: string; count: number }[] | null;
};
