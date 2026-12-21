/**
 * Bienes de uso (tabla vehicles) con su amortización, un ajuste de valor y una baja por venta.
 * Usa las mismas funciones de cálculo que la app.
 */
import {
  calculateEndDate,
  generateDepreciationSchedule,
  recalculateScheduleFromPeriod,
} from '../../src/modules/accounting/features/fixed-assets/depreciation/lib/calculations';
import type { DatedTask } from './accounting-shared';
import { bankMovement } from './accounting-shared';
import type { DemoContext } from './context';
import { d, r2 } from './context';

const GROSS_ACCOUNT = '1.2.1.01';
const ACCUMULATED_ACCOUNT = '1.2.1.02';
const EXPENSE_ACCOUNT = '5.2.07';
const DISPOSAL_ACCOUNT = '4.2.01';
/** Última cuota contabilizada (la de diciembre queda pendiente) */
const POSTED_UNTIL = '2026-11-30';

interface AssetDef {
  internNumber: string;
  description: string;
  costCenter: string;
  acquired: string;
  /** Fecha de la primera cuota (fin de mes) */
  start: string;
  gross: number;
  salvage: number;
  months: number;
  /** Tasa anual: si está, el método es saldo decreciente */
  rate?: number;
  serie?: string;
  brand?: string;
  model?: string;
  type?: string;
  domain?: string;
  chassis?: string;
  engine?: string;
  year?: string;
  kilometer?: string;
  /** Alta de 2026 pagada por banco (código de cuenta) */
  paidFrom?: string;
  sale?: { date: string; price: number; bank: string };
  adjustment?: { date: string; newValue: number; reason: string };
}

/** Los bienes anteriores a 2026 suman 9.800.000 de origen y 1.450.000 amortizados (asiento de apertura) */
const ASSETS: AssetDef[] = [
  { internNumber: 'BU-001', description: 'Utilitario Renault Kangoo Express', costCenter: 'Logística', acquired: '2025-03-12', start: '2025-03-31', gross: 3_600_000, salvage: 600_000, months: 60, brand: 'Renault', model: 'Kangoo Express', type: 'Utilitario', domain: 'PLQ482', chassis: '8A1FC1T15FL482913', engine: 'K4MJ730Q118244', year: '2015', kilometer: '148200' },
  { internNumber: 'BU-002', description: 'Autoelevador Toyota 2,5 t', costCenter: 'Depósito', acquired: '2025-01-15', start: '2025-01-31', gross: 2_160_000, salvage: 360_000, months: 60, serie: '8FG25-61477', brand: 'Toyota', model: '8FG25', type: 'Autoelevador', year: '2012', sale: { date: '2026-10-20', price: 1_900_000, bank: '1.1.1.04' } },
  { internNumber: 'BU-003', description: 'Plegadora hidráulica 2,5 m', costCenter: 'Depósito', acquired: '2025-01-20', start: '2025-01-31', gross: 1_800_000, salvage: 0, months: 120, serie: 'PH-2500-0932', adjustment: { date: '2026-10-15', newValue: 1_980_000, reason: 'Revaluación según tasación técnica de octubre 2026' } },
  { internNumber: 'BU-004', description: 'Servidor Dell PowerEdge T150', costCenter: 'Administración', acquired: '2025-05-08', start: '2025-05-31', gross: 900_000, salvage: 0, months: 36, serie: 'DL-T150-7HX21' },
  { internNumber: 'BU-005', description: 'Mobiliario de oficina (escritorios y sillas)', costCenter: 'Administración', acquired: '2025-03-20', start: '2025-03-31', gross: 620_000, salvage: 20_000, months: 120 },
  { internNumber: 'BU-006', description: 'Notebook HP ProBook 450', costCenter: 'Comercial', acquired: '2025-05-22', start: '2025-05-31', gross: 720_000, salvage: 0, months: 36, serie: '5CD4218KLM' },
  { internNumber: 'BU-007', description: 'Notebook Lenovo ThinkPad E14', costCenter: 'Dirección', acquired: '2026-05-20', start: '2026-05-31', gross: 1_350_000, salvage: 180_000, months: 36, rate: 66.67, serie: 'PF4XK9T2', paidFrom: '1.1.1.04' },
  { internNumber: 'BU-008', description: 'Estanterías metálicas para depósito', costCenter: 'Depósito', acquired: '2026-08-10', start: '2026-08-31', gross: 960_000, salvage: 0, months: 120, paidFrom: '1.1.1.04' },
];

/** Marca, modelo y tipo de los rodados (catálogos que usan los bienes con dominio) */
async function resolveCatalog(ctx: DemoContext, def: AssetDef) {
  const { db, companyId } = ctx;
  if (!def.brand || !def.model || !def.type) return {};
  const brand = await db.vehicleBrand.upsert({
    where: { companyId_name: { companyId, name: def.brand } },
    update: {},
    create: { companyId, name: def.brand },
    select: { id: true },
  });
  const model = await db.vehicleModel.upsert({
    where: { brandId_name: { brandId: brand.id, name: def.model } },
    update: {},
    create: { brandId: brand.id, name: def.model },
    select: { id: true },
  });
  const type = await db.vehicleType.upsert({
    where: { companyId_name: { companyId, name: def.type } },
    update: {},
    create: { companyId, name: def.type },
    select: { id: true },
  });
  return { brandId: brand.id, modelId: model.id, typeId: type.id };
}

export async function fixedAssetTasks(ctx: DemoContext): Promise<DatedTask[]> {
  const { db, companyId, userId } = ctx;
  const tasks: DatedTask[] = [];
  const fy2026 = await db.fiscalYear.findFirstOrThrow({
    where: { companyId, number: 2 },
    select: { openingEntryId: true },
  });

  for (const def of ASSETS) {
    const vehicle = await db.vehicle.create({
      data: {
        companyId,
        internNumber: def.internNumber,
        description: def.description,
        acquisitionDate: d(def.acquired),
        serie: def.serie ?? null,
        domain: def.domain ?? null,
        chassis: def.chassis ?? null,
        engine: def.engine ?? null,
        year: def.year ?? null,
        kilometer: def.kilometer ?? '0',
        price: def.gross,
        currency: 'ARS',
        titularityType: 'OWNED',
        costCenterId: ctx.costCenters[def.costCenter],
        ...(await resolveCatalog(ctx, def)),
        createdAt: d(def.acquired),
      },
      select: { id: true },
    });

    // Alta del año pagada por transferencia
    const { paidFrom } = def;
    if (paidFrom) {
      tasks.push({
        date: def.acquired,
        run: async () => {
          const description = `Alta de bien de uso: ${def.description}`;
          await ctx.postEntry({
            date: d(def.acquired),
            description,
            lines: [
              { account: GROSS_ACCOUNT, debit: def.gross, description: `Alta - ${def.description}` },
              { account: paidFrom, credit: def.gross, description: 'Pago por transferencia' },
            ],
          });
          await bankMovement(ctx, { accountCode: paidFrom, type: 'TRANSFER_OUT', amount: def.gross, date: def.acquired, description });
        },
      });
    }

    // Configuración de amortización y cronograma completo
    const method = def.rate ? 'DECLINING_BALANCE' : 'STRAIGHT_LINE';
    let schedule = generateDepreciationSchedule({
      method,
      grossValue: def.gross,
      salvageValue: def.salvage,
      usefulLifeMonths: def.months,
      startDate: d(def.start),
      depreciationRate: def.rate,
    });
    const { adjustment, sale } = def;
    let revaluation: { previousValue: number; difference: number } | null = null;
    if (adjustment) {
      // Igual que createValueAdjustment: se recalculan sólo las cuotas posteriores al ajuste
      const posted = schedule.filter((e) => e.scheduledDate <= d(adjustment.date));
      const pending = schedule.slice(posted.length);
      const last = posted[posted.length - 1];
      revaluation = {
        previousValue: last.bookValueAfter,
        difference: r2(adjustment.newValue - last.bookValueAfter),
      };
      schedule = [
        ...posted,
        ...recalculateScheduleFromPeriod(
          {
            method,
            newBookValue: adjustment.newValue,
            salvageValue: def.salvage,
            remainingMonths: pending.length,
            depreciationRate: def.rate,
            startPeriodNumber: pending[0].periodNumber,
            startDate: pending[0].scheduledDate,
          },
          last.accumulatedAmount
        ),
      ];
    }

    // Lo devengado antes de 2026 está incluido en el asiento de apertura
    const cutoff = sale && sale.date < POSTED_UNTIL ? sale.date : POSTED_UNTIL;
    const isOpening = (e: (typeof schedule)[number]) => e.scheduledDate < d('2026-01-01');
    const depreciation = await db.vehicleDepreciation.create({
      data: {
        vehicleId: vehicle.id,
        companyId,
        method,
        grossValue: def.gross,
        salvageValue: def.salvage,
        currentBookValue: def.gross,
        usefulLifeMonths: def.months,
        startDate: d(def.start),
        endDate: calculateEndDate(d(def.start), def.months),
        depreciationRate: def.rate ?? null,
        createdBy: userId,
        createdAt: d(def.acquired),
        scheduleEntries: {
          create: schedule.map((e) => ({
            ...e,
            ...(isOpening(e)
              ? { isPosted: true, journalEntryId: fy2026.openingEntryId, postedDate: e.scheduledDate, postedBy: userId }
              : {}),
          })),
        },
      },
      select: { id: true },
    });

    const track = async (e: (typeof schedule)[number]) => {
      await db.vehicleDepreciation.update({
        where: { id: depreciation.id },
        data: { currentBookValue: e.bookValueAfter, totalDepreciated: e.accumulatedAmount, lastDepreciationDate: e.scheduledDate },
      });
    };
    const lastOpening = schedule.filter(isOpening).pop();
    if (lastOpening) await track(lastOpening);

    // Cuotas de 2026 contabilizadas (mismos textos que postDepreciationEntry)
    for (const e of schedule) {
      const date = e.scheduledDate.toISOString().slice(0, 10);
      if (isOpening(e) || date > cutoff) continue;
      tasks.push({
        date,
        run: async () => {
          const journalEntryId = await ctx.postEntry({
            date: d(date),
            description: `Depreciación período ${e.periodNumber}: Bien ${def.description}`,
            lines: [
              { account: EXPENSE_ACCOUNT, debit: e.amount, description: `Gasto depreciación - Bien ${def.description}`, costCenterId: ctx.costCenters[def.costCenter] },
              { account: ACCUMULATED_ACCOUNT, credit: e.amount, description: `Depreciación acumulada - Bien ${def.description}` },
            ],
          });
          await db.depreciationScheduleEntry.update({
            where: { depreciationId_periodNumber: { depreciationId: depreciation.id, periodNumber: e.periodNumber } },
            data: { isPosted: true, journalEntryId, postedDate: d(date), postedBy: userId },
          });
          await track(e);
        },
      });
    }

    // Ajuste de valor (la app contabiliza la suba contra el resultado de bienes de uso)
    if (adjustment && revaluation) {
      const { previousValue, difference } = revaluation;
      if (difference <= 0) throw new Error('El ajuste de la demo debe ser una revaluación');
      tasks.push({
        date: adjustment.date,
        run: async () => {
          const journalEntryId = await ctx.postEntry({
            date: d(adjustment.date),
            description: `Ajuste de valor bien ${def.description}: ${adjustment.reason}`,
            lines: [
              { account: GROSS_ACCOUNT, debit: difference, description: `Revaluación - Bien ${def.description}` },
              { account: DISPOSAL_ACCOUNT, credit: difference, description: `Resultado por revaluación - Bien ${def.description}` },
            ],
          });
          await db.assetValueAdjustment.create({
            data: {
              vehicleId: vehicle.id,
              companyId,
              date: d(adjustment.date),
              previousValue,
              newValue: adjustment.newValue,
              differenceAmount: difference,
              reason: adjustment.reason,
              journalEntryId,
              createdBy: userId,
              createdAt: d(adjustment.date),
            },
          });
          await db.vehicleDepreciation.update({
            where: { id: depreciation.id },
            data: { grossValue: { increment: difference }, currentBookValue: adjustment.newValue },
          });
        },
      });
    }

    // Baja por venta: asiento como createJournalEntryForAssetSale + cobro del precio
    if (sale) {
      tasks.push({
        date: sale.date,
        run: async () => {
          const dep = await db.vehicleDepreciation.findUniqueOrThrow({ where: { id: depreciation.id } });
          await ctx.postEntry({
            date: d(sale.date),
            description: `Baja por venta de activo fijo: Bien ${def.description}`,
            lines: [
              { account: ACCUMULATED_ACCOUNT, debit: Number(dep.totalDepreciated), description: `Baja dep. acumulada - Bien ${def.description}` },
              { account: GROSS_ACCOUNT, credit: Number(dep.grossValue), description: `Baja bien de uso - ${def.description}` },
              { account: DISPOSAL_ACCOUNT, debit: Number(dep.currentBookValue), description: `Resultado por venta - Bien ${def.description}` },
            ],
          });
          const description = `Cobro venta de bien de uso: ${def.description}`;
          await ctx.postEntry({
            date: d(sale.date),
            description,
            lines: [
              { account: sale.bank, debit: sale.price, description: 'Transferencia del comprador' },
              { account: DISPOSAL_ACCOUNT, credit: sale.price, description: `Precio de venta - Bien ${def.description}` },
            ],
          });
          await bankMovement(ctx, { accountCode: sale.bank, type: 'TRANSFER_IN', amount: sale.price, date: sale.date, description });
          await db.vehicle.update({
            where: { id: vehicle.id },
            data: { isActive: false, terminationDate: d(sale.date), terminationReason: 'SALE' },
          });
          await db.vehicleDepreciation.update({ where: { id: depreciation.id }, data: { status: 'COMPLETED' } });
        },
      });
    }
  }
  return tasks;
}
