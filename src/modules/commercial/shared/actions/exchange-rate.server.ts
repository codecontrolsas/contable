'use server';

import moment from 'moment';
import { prisma } from '@/shared/lib/prisma';
import { logger } from '@/shared/lib/logger';
import { getActiveCompanyId } from '@/shared/lib/company';
import { checkAnyPermission } from '@/shared/lib/permissions';

export interface UsdSellRate {
  rate: number;
  /** Fecha de la cotización usada (YYYY-MM-DD): puede ser anterior a la pedida */
  date: string;
}

/**
 * Dólar vendedor cargado en Contabilidad → Tipos de cambio para una fecha,
 * o el último anterior. Se usa para precargar el TC de facturas y recibos.
 */
export async function getUsdSellRate(date: string): Promise<UsdSellRate | null> {
  const allowed = await checkAnyPermission([
    { module: 'commercial.invoices', action: 'view' },
    { module: 'commercial.treasury.receipts', action: 'view' },
  ]);
  if (!allowed) return null;

  const companyId = await getActiveCompanyId();
  if (!companyId) return null;

  const day = moment.utc(date, 'YYYY-MM-DD', true);
  if (!day.isValid()) return null;

  try {
    const rate = await prisma.exchangeRate.findFirst({
      where: { companyId, currency: 'USD', date: { lte: day.toDate() } },
      orderBy: { date: 'desc' },
      select: { sellRate: true, date: true },
    });
    if (!rate) return null;
    return { rate: Number(rate.sellRate), date: moment.utc(rate.date).format('YYYY-MM-DD') };
  } catch (error) {
    logger.error('Error al obtener el dólar vendedor', { data: { error, companyId, date } });
    return null;
  }
}
