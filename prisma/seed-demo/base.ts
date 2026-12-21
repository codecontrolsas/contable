/**
 * Base contable de la demo: plan de cuentas, configuración contable, ejercicios,
 * períodos, centros de costo y asiento de apertura.
 */
import type { DemoContext } from './context';
import { d } from './context';

type AccType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
type Aux = 'CUSTOMER' | 'SUPPLIER' | 'COST_CENTER';

/** [código, nombre, tipo, naturaleza (D/C), auxiliar] */
const CHART: [string, string, AccType, 'D' | 'C', Aux?][] = [
  ['1', 'ACTIVO', 'ASSET', 'D'],
  ['1.1', 'ACTIVO CORRIENTE', 'ASSET', 'D'],
  ['1.1.1', 'CAJA Y BANCOS', 'ASSET', 'D'],
  ['1.1.1.01', 'Caja General', 'ASSET', 'D'],
  ['1.1.1.02', 'Caja Chica', 'ASSET', 'D'],
  ['1.1.1.03', 'Banco Nación - Cuenta Corriente', 'ASSET', 'D'],
  ['1.1.1.04', 'Banco Galicia - Cuenta Corriente', 'ASSET', 'D'],
  ['1.1.1.05', 'Valores a Depositar', 'ASSET', 'D'],
  ['1.1.1.06', 'Mercado Pago', 'ASSET', 'D'],
  ['1.1.2', 'CRÉDITOS POR VENTAS', 'ASSET', 'D'],
  ['1.1.2.01', 'Deudores por Ventas', 'ASSET', 'D', 'CUSTOMER'],
  ['1.1.2.02', 'Cheques Rechazados', 'ASSET', 'D', 'CUSTOMER'],
  ['1.1.2.03', 'Tarjetas a Cobrar', 'ASSET', 'D'],
  ['1.1.3', 'CRÉDITOS FISCALES', 'ASSET', 'D'],
  ['1.1.3.01', 'IVA Crédito Fiscal', 'ASSET', 'D'],
  ['1.1.3.02', 'Retenciones IVA Sufridas', 'ASSET', 'D'],
  ['1.1.3.03', 'Retenciones Ganancias Sufridas', 'ASSET', 'D'],
  ['1.1.3.04', 'Retenciones IIBB Sufridas', 'ASSET', 'D'],
  ['1.1.3.05', 'Retenciones SUSS Sufridas', 'ASSET', 'D'],
  ['1.1.3.06', 'Percepciones IVA Sufridas', 'ASSET', 'D'],
  ['1.1.3.07', 'Percepciones IIBB Sufridas', 'ASSET', 'D'],
  ['1.1.3.08', 'IVA Saldo a Favor', 'ASSET', 'D'],
  ['1.1.4', 'BIENES DE CAMBIO', 'ASSET', 'D'],
  ['1.1.4.01', 'Mercaderías', 'ASSET', 'D'],
  ['1.1.5', 'OTROS CRÉDITOS', 'ASSET', 'D'],
  ['1.1.5.01', 'Anticipos a Proveedores', 'ASSET', 'D', 'SUPPLIER'],
  ['1.2', 'ACTIVO NO CORRIENTE', 'ASSET', 'D'],
  ['1.2.1', 'BIENES DE USO', 'ASSET', 'D'],
  ['1.2.1.01', 'Bienes de Uso - Valor de Origen', 'ASSET', 'D'],
  ['1.2.1.02', 'Amortización Acumulada Bienes de Uso', 'ASSET', 'C'],
  ['2', 'PASIVO', 'LIABILITY', 'C'],
  ['2.1', 'PASIVO CORRIENTE', 'LIABILITY', 'C'],
  ['2.1.1', 'DEUDAS COMERCIALES', 'LIABILITY', 'C'],
  ['2.1.1.01', 'Proveedores', 'LIABILITY', 'C', 'SUPPLIER'],
  ['2.1.1.02', 'Tarjetas de Crédito a Pagar', 'LIABILITY', 'C'],
  ['2.1.1.03', 'Anticipos de Clientes', 'LIABILITY', 'C', 'CUSTOMER'],
  ['2.1.2', 'DEUDAS FISCALES', 'LIABILITY', 'C'],
  ['2.1.2.01', 'IVA Débito Fiscal', 'LIABILITY', 'C'],
  ['2.1.2.02', 'IVA a Pagar', 'LIABILITY', 'C'],
  ['2.1.2.03', 'Retenciones IVA a Depositar', 'LIABILITY', 'C'],
  ['2.1.2.04', 'Retenciones Ganancias a Depositar', 'LIABILITY', 'C'],
  ['2.1.2.05', 'Retenciones IIBB a Depositar', 'LIABILITY', 'C'],
  ['2.1.2.06', 'Retenciones SUSS a Depositar', 'LIABILITY', 'C'],
  ['2.1.2.07', 'Percepciones IVA a Depositar', 'LIABILITY', 'C'],
  ['2.1.2.08', 'Percepciones IIBB a Depositar', 'LIABILITY', 'C'],
  ['2.1.3', 'DEUDAS SOCIALES', 'LIABILITY', 'C'],
  ['2.1.3.01', 'Sueldos a Pagar', 'LIABILITY', 'C'],
  ['2.1.3.02', 'Cargas Sociales a Pagar', 'LIABILITY', 'C'],
  ['2.1.4', 'OTRAS DEUDAS', 'LIABILITY', 'C'],
  ['2.1.4.01', 'Cuentas Particulares Socios', 'LIABILITY', 'C'],
  ['2.1.4.02', 'Préstamos Bancarios', 'LIABILITY', 'C'],
  ['3', 'PATRIMONIO NETO', 'EQUITY', 'C'],
  ['3.1', 'CAPITAL', 'EQUITY', 'C'],
  ['3.1.01', 'Capital Social', 'EQUITY', 'C'],
  ['3.2', 'RESULTADOS', 'EQUITY', 'C'],
  ['3.2.01', 'Resultados No Asignados', 'EQUITY', 'C'],
  ['3.2.02', 'Resultado del Ejercicio', 'EQUITY', 'C'],
  ['4', 'INGRESOS', 'REVENUE', 'C'],
  ['4.1', 'VENTAS', 'REVENUE', 'C'],
  ['4.1.01', 'Ventas de Mercaderías', 'REVENUE', 'C'],
  ['4.1.02', 'Ventas de Servicios', 'REVENUE', 'C'],
  ['4.2', 'OTROS INGRESOS', 'REVENUE', 'C'],
  ['4.2.01', 'Resultado Venta Bienes de Uso', 'REVENUE', 'C'],
  ['4.2.02', 'Intereses Ganados', 'REVENUE', 'C'],
  ['4.2.03', 'Diferencia de Cambio', 'REVENUE', 'C'],
  ['5', 'EGRESOS', 'EXPENSE', 'D'],
  ['5.1', 'COSTOS', 'EXPENSE', 'D'],
  ['5.1.01', 'Costo de Mercaderías Vendidas', 'EXPENSE', 'D'],
  ['5.1.02', 'Compras', 'EXPENSE', 'D'],
  ['5.2', 'GASTOS DE ADMINISTRACIÓN', 'EXPENSE', 'D'],
  ['5.2.01', 'Gastos Generales', 'EXPENSE', 'D', 'COST_CENTER'],
  ['5.2.02', 'Sueldos y Jornales', 'EXPENSE', 'D', 'COST_CENTER'],
  ['5.2.03', 'Cargas Sociales', 'EXPENSE', 'D', 'COST_CENTER'],
  ['5.2.04', 'Alquileres', 'EXPENSE', 'D'],
  ['5.2.05', 'Servicios (luz, gas, internet)', 'EXPENSE', 'D'],
  ['5.2.06', 'Honorarios Profesionales', 'EXPENSE', 'D'],
  ['5.2.07', 'Amortización Bienes de Uso', 'EXPENSE', 'D'],
  ['5.3', 'GASTOS DE COMERCIALIZACIÓN', 'EXPENSE', 'D'],
  ['5.3.01', 'Publicidad', 'EXPENSE', 'D'],
  ['5.3.02', 'Fletes', 'EXPENSE', 'D'],
  ['5.4', 'GASTOS FINANCIEROS', 'EXPENSE', 'D'],
  ['5.4.01', 'Gastos Bancarios', 'EXPENSE', 'D'],
  ['5.4.02', 'Intereses Pagados', 'EXPENSE', 'D'],
  ['5.4.03', 'RECPAM', 'EXPENSE', 'D'],
];

const COST_CENTERS = ['Administración', 'Comercial', 'Depósito', 'Logística', 'Dirección'];

export async function seedBase(ctx: DemoContext) {
  const { db, companyId } = ctx;

  // Plan de cuentas (padres primero: el orden del array lo garantiza)
  const codes = new Set(CHART.map((c) => c[0]));
  for (const [code, name, type, nature, aux] of CHART) {
    const parentCode = code.includes('.') ? code.slice(0, code.lastIndexOf('.')) : null;
    const isLeaf = !CHART.some((c) => c[0].startsWith(`${code}.`));
    const created = await db.account.create({
      data: {
        companyId,
        code,
        name,
        type,
        nature: nature === 'D' ? 'DEBIT' : 'CREDIT',
        parentId: parentCode && codes.has(parentCode) ? ctx.accounts[parentCode] : null,
        isLeaf,
        requiresAuxiliary: aux ?? null,
        adjustableByInflation: code.startsWith('1.2') || code.startsWith('3.1'),
      },
      select: { id: true },
    });
    ctx.accounts[code] = created.id;
  }

  for (const name of COST_CENTERS) {
    const cc = await db.costCenter.create({ data: { companyId, name }, select: { id: true } });
    ctx.costCenters[name] = cc.id;
  }

  const a = ctx.accounts;
  const settings = await db.accountingSettings.create({
    data: {
      companyId,
      fiscalYearStart: d('2026-01-01'),
      fiscalYearEnd: d('2026-12-31'),
      lastEntryNumber: 0,
      salesAccountId: a['4.1.01'],
      purchasesAccountId: a['5.1.02'],
      receivablesAccountId: a['1.1.2.01'],
      payablesAccountId: a['2.1.1.01'],
      vatDebitAccountId: a['2.1.2.01'],
      vatCreditAccountId: a['1.1.3.01'],
      defaultCashAccountId: a['1.1.1.01'],
      defaultBankAccountId: a['1.1.1.03'],
      expensesAccountId: a['5.2.01'],
      resultAccountId: a['3.2.02'],
      withholdingIvaEmittedAccountId: a['2.1.2.03'],
      withholdingGananciasEmittedAccountId: a['2.1.2.04'],
      withholdingIibbEmittedAccountId: a['2.1.2.05'],
      withholdingSussEmittedAccountId: a['2.1.2.06'],
      withholdingIvaSufferedAccountId: a['1.1.3.02'],
      withholdingGananciasSufferedAccountId: a['1.1.3.03'],
      withholdingIibbSufferedAccountId: a['1.1.3.04'],
      withholdingSussSufferedAccountId: a['1.1.3.05'],
      fixedAssetAccountId: a['1.2.1.01'],
      accumulatedDepreciationAccountId: a['1.2.1.02'],
      depreciationExpenseAccountId: a['5.2.07'],
      assetDisposalGainLossAccountId: a['4.2.01'],
      perceptionIvaCollectedAccountId: a['2.1.2.07'],
      perceptionIibbCollectedAccountId: a['2.1.2.08'],
      perceptionIvaSufferedAccountId: a['1.1.3.06'],
      perceptionIibbSufferedAccountId: a['1.1.3.07'],
      cogsAccountId: a['5.1.01'],
      inventoryAccountId: a['1.1.4.01'],
      checksReceivedAccountId: a['1.1.1.05'],
      checksRejectedAccountId: a['1.1.2.02'],
      vatPayableAccountId: a['2.1.2.02'],
      vatBalanceAccountId: a['1.1.3.08'],
      recpamAccountId: a['5.4.03'],
    },
    select: { id: true },
  });
  // Overrides de IVA por alícuota (mismas cuentas, para que la tabla tenga ejemplos)
  for (const [vatRate, side, code] of [
    [21, 'DEBIT', '2.1.2.01'],
    [10.5, 'DEBIT', '2.1.2.01'],
    [21, 'CREDIT', '1.1.3.01'],
    [10.5, 'CREDIT', '1.1.3.01'],
  ] as const) {
    await db.accountingVatAccount.create({
      data: { settingsId: settings.id, vatRate, side, accountId: a[code] },
    });
  }

  // Ejercicios: 2025 cerrado, 2026 abierto (en curso)
  const fy2025 = await db.fiscalYear.create({
    data: {
      companyId,
      number: 1,
      startDate: d('2025-01-01'),
      endDate: new Date('2025-12-31T23:59:59.000Z'),
      isClosed: true,
      closedAt: d('2026-01-20'),
      closedBy: ctx.userId,
    },
  });
  const fy2026 = await db.fiscalYear.create({
    data: {
      companyId,
      number: 2,
      startDate: d('2026-01-01'),
      endDate: new Date('2026-12-31T23:59:59.000Z'),
    },
  });
  ctx.fiscalYears.push(
    { id: fy2025.id, number: 1, start: new Date('2025-01-01T00:00:00Z'), end: fy2025.endDate, isClosed: true },
    { id: fy2026.id, number: 2, start: new Date('2026-01-01T00:00:00Z'), end: fy2026.endDate, isClosed: false }
  );

  for (const [fy, year, closedUntil] of [
    [fy2025, 2025, 12],
    [fy2026, 2026, 9],
  ] as const) {
    for (let month = 1; month <= 12; month++) {
      const closed = month <= closedUntil;
      const p = await db.accountingPeriod.create({
        data: {
          fiscalYearId: fy.id,
          year,
          month,
          isClosed: closed,
          closedAt: closed ? d(`${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-10`) : null,
          closedBy: closed ? ctx.userId : null,
        },
      });
      ctx.periods[`${year}-${String(month).padStart(2, '0')}`] = p.id;
    }
  }
  const opening = await db.accountingPeriod.create({
    data: { fiscalYearId: fy2026.id, year: 2026, month: 1, type: 'OPENING', isClosed: true, closedAt: d('2026-01-20'), closedBy: ctx.userId },
  });
  ctx.periods['2026-OPENING'] = opening.id;

  // Asiento de apertura 2026 (saldos al cierre de 2025)
  const openingEntryId = await ctx.postEntry({
    date: d('2026-01-01'),
    description: 'Asiento de apertura ejercicio 2026',
    periodType: 'OPENING',
    lines: [
      { account: '1.1.1.01', debit: 350_000 },
      { account: '1.1.1.03', debit: 8_500_000 },
      { account: '1.1.1.04', debit: 3_200_000 },
      { account: '1.1.4.01', debit: 6_400_000 },
      { account: '1.2.1.01', debit: 9_800_000 },
      { account: '1.2.1.02', credit: 1_450_000 },
      { account: '3.1.01', credit: 15_000_000 },
      { account: '3.2.01', credit: 11_800_000 },
    ],
  });
  await db.fiscalYear.update({ where: { id: fy2026.id }, data: { openingEntryId } });

  // Períodos bloqueados hasta septiembre 2026 (octubre a diciembre quedan abiertos para probar)
  await db.accountingSettings.update({
    where: { companyId },
    data: { lockedUntilDate: new Date('2026-09-30T23:59:59.000Z') },
  });
}
