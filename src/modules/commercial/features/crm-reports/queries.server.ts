'use server';

import moment from 'moment';
import { z } from 'zod';
import { checkPermission } from '@/shared/lib/permissions';
import {
  INDICATORS,
  INDICATOR_IDS,
  previousPeriod,
  resolvePeriod,
  todayKey,
  daysBetweenKeys,
  trendMonths,
  type IndicatorId,
  type Period,
  type PeriodPreset,
} from '@/shared/lib/followup';
import { UserFacingError } from '@/shared/utils/action-result';
import { requireCompanyId, rethrowFollowupError } from '@/modules/commercial/features/followup/helpers.server';
import {
  computePeriodIndicator,
  computeSnapshotIndicator,
  loadPeriodData,
  loadSnapshotData,
} from './indicators.server';
import type { CrmReport, IndicatorDetail, IndicatorValue, ReportRequest } from './types';

const dayKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((key) => moment.utc(key, 'YYYY-MM-DD', true).isValid());

const MAX_RANGE_DAYS = 3 * 366;

const periodSchema = z
  .object({
    preset: z.enum(['this_month', 'last_month', 'this_quarter', 'this_year', 'range']),
    range: z.object({ from: dayKey, to: dayKey }).optional(),
  })
  .refine((p) => p.preset !== 'range' || (p.range !== undefined && p.range.from <= p.range.to))
  .refine((p) => p.preset !== 'range' || !p.range || daysBetweenKeys(p.range.from, p.range.to) <= MAX_RANGE_DAYS);

const indicatorSchema = z.enum(INDICATOR_IDS as [IndicatorId, ...IndicatorId[]]);

const INVALID_PERIOD = 'Período inválido';
const INVALID_INDICATOR = 'Indicador inválido';

/** La URL puede traer cualquier valor: todo se valida antes de tocar la base. */
function parsePeriod(req: { preset: PeriodPreset; range?: Period }): { preset: PeriodPreset; period: Period; previous: Period } {
  const parsed = periodSchema.safeParse({ preset: req.preset, range: req.range });
  if (!parsed.success) throw new UserFacingError(INVALID_PERIOD);
  const { preset, range } = parsed.data;
  const period = resolvePeriod(preset, todayKey(), range);
  return { preset, period, previous: previousPeriod(preset, period) };
}

/** Indicadores pedidos, sin repetidos y en el orden recibido. */
function parseIndicators(indicators: unknown): IndicatorId[] {
  const parsed = z.array(indicatorSchema).safeParse(indicators);
  if (!parsed.success) throw new UserFacingError(INVALID_INDICATOR);
  return [...new Set(parsed.data)];
}

const isSnapshot = (id: IndicatorId) => INDICATORS[id].kind === 'snapshot';

/**
 * Valor de cada indicador pedido para el período y el anterior. Se trae cada fuente una sola vez para ambos
 * períodos y solo las que necesitan los indicadores pedidos.
 */
export async function getCrmReport(req: ReportRequest): Promise<CrmReport> {
  await checkPermission('commercial.crm-reports', 'view', { redirect: true });
  try {
    const { period, previous } = parsePeriod(req);
    const indicators = parseIndicators(req.indicators);
    const companyId = await requireCompanyId();

    const periodIds = indicators.filter((id) => !isSnapshot(id));
    const snapshotIds = indicators.filter(isSnapshot);
    const [periodData, snapshotData] = await Promise.all([
      periodIds.length > 0
        ? loadPeriodData(companyId, { from: previous.from, to: period.to }, new Set(periodIds))
        : null,
      snapshotIds.length > 0 ? loadSnapshotData(companyId, new Set(snapshotIds)) : null,
    ]);

    const values: IndicatorValue[] = indicators.map((id) => {
      if (isSnapshot(id) && snapshotData) {
        return { id, ...computeSnapshotIndicator(id, snapshotData).measure, previous: null };
      }
      if (!periodData) throw new Error('Faltan datos del período');
      return {
        id,
        ...computePeriodIndicator(id, period, periodData).measure,
        previous: computePeriodIndicator(id, previous, periodData).measure,
      };
    });
    return { period, previous, values };
  } catch (error) {
    rethrowFollowupError(error, 'Error al calcular los reportes comerciales', { preset: req.preset });
  }
}

/** Registros que componen un indicador y, en los de período, la tendencia de los últimos meses. */
export async function getIndicatorDetail(
  id: IndicatorId,
  req: Omit<ReportRequest, 'indicators'>
): Promise<IndicatorDetail> {
  await checkPermission('commercial.crm-reports', 'view', { redirect: true });
  try {
    if (!indicatorSchema.safeParse(id).success) throw new UserFacingError(INVALID_INDICATOR);
    const { period, previous } = parsePeriod(req);
    const companyId = await requireCompanyId();

    if (isSnapshot(id)) {
      const data = await loadSnapshotData(companyId, new Set([id]));
      const computed = computeSnapshotIndicator(id, data);
      // Los presupuestos sin respuesta cuentan para todos, pero listarlos exige poder ver presupuestos
      if (id === 'quotes_no_reply' && !(await checkPermission('commercial.quotes', 'view')).allowed) {
        return { rows: [], trend: null };
      }
      return { rows: computed.rows, trend: null };
    }

    const months = trendMonths(period);
    const from = [months[0].from, previous.from, period.from].sort()[0];
    const to = [months[months.length - 1].to, period.to].sort().reverse()[0];
    const data = await loadPeriodData(companyId, { from, to }, new Set([id]));
    return {
      rows: computePeriodIndicator(id, period, data).rows,
      trend: months.map((month) => ({ month: month.from.slice(0, 7), count: computePeriodIndicator(id, month, data).total })),
    };
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener el detalle del indicador', { id, preset: req.preset });
  }
}
