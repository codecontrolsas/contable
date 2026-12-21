/**
 * Presupuestos y revisiones, asientos recurrentes, cotizaciones, índices de inflación
 * y plantillas de PDF por tipo de documento.
 */
import { PARKING_RENT } from './accounting-entries';
import type { DemoContext } from './context';
import { acc, d, r2 } from './context';

const sum = (amounts: number[]) => r2(amounts.reduce((s, n) => s + n, 0));
const flat = (amount: number) => Array.from({ length: 12 }, () => amount);
/** Presupuesto que sube desde un mes dado: steps = [[desdeMes, importe], ...] */
const stepped = (steps: [number, number][]) =>
  Array.from({ length: 12 }, (_, i) => steps.filter(([from]) => from <= i + 1).pop()?.[1] ?? 0);

interface BudgetDef {
  account: string;
  year?: number;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  amounts: number[];
  notes?: string;
  revisions?: { date: string; amounts: number[]; reason: string }[];
}

const BUDGETS: BudgetDef[] = [
  {
    account: '4.1.01',
    status: 'ACTIVE',
    amounts: stepped([[1, 2_400_000], [4, 2_700_000], [7, 3_000_000], [10, 3_400_000]]),
    notes: 'Objetivo comercial 2026',
    revisions: [
      { date: '2026-07-15', amounts: stepped([[1, 2_400_000], [4, 2_700_000], [7, 2_800_000], [10, 3_200_000]]), reason: 'Baja de la demanda de obra en el primer semestre' },
    ],
  },
  { account: '4.1.02', status: 'ACTIVE', amounts: flat(350_000), notes: 'Corte, plegado y fletes' },
  { account: '5.1.01', status: 'ACTIVE', amounts: stepped([[1, 1_650_000], [7, 2_000_000]]) },
  { account: '5.2.01', status: 'ACTIVE', amounts: flat(150_000) },
  {
    account: '5.2.02',
    status: 'ACTIVE',
    amounts: [1_050_000, 1_050_000, 1_050_000, 1_050_000, 1_050_000, 1_575_000, 1_100_000, 1_100_000, 1_100_000, 1_100_000, 1_100_000, 1_650_000],
    notes: 'Incluye SAC en junio y diciembre',
    revisions: [
      { date: '2026-04-20', amounts: [1_050_000, 1_050_000, 1_095_000, 1_095_000, 1_140_000, 1_710_000, 1_150_000, 1_150_000, 1_150_000, 1_150_000, 1_150_000, 1_725_000], reason: 'Acuerdo paritario marzo-junio' },
      { date: '2026-08-05', amounts: [1_050_000, 1_050_000, 1_095_000, 1_095_000, 1_140_000, 1_710_000, 1_190_000, 1_190_000, 1_235_000, 1_235_000, 1_280_000, 1_920_000], reason: 'Acuerdo paritario segundo semestre' },
    ],
  },
  { account: '5.2.03', status: 'ACTIVE', amounts: [277_000, 277_000, 289_000, 289_000, 301_000, 451_000, 314_000, 314_000, 326_000, 326_000, 338_000, 507_000] },
  { account: '5.2.04', status: 'ACTIVE', amounts: flat(PARKING_RENT.amount), notes: 'Cocheras; el local se presupuesta aparte' },
  { account: '5.2.05', status: 'ACTIVE', amounts: flat(120_000) },
  { account: '5.2.06', status: 'ACTIVE', amounts: flat(110_000) },
  { account: '5.2.07', status: 'ACTIVE', amounts: stepped([[1, 145_000], [5, 215_000]]), notes: 'Según cronograma de bienes de uso' },
  { account: '5.4.02', status: 'ACTIVE', amounts: stepped([[1, 0], [3, 560_000]]), notes: 'Préstamo Banco Nación' },
  { account: '5.3.01', status: 'DRAFT', amounts: flat(60_000), notes: 'Pendiente de aprobación' },
  { account: '5.4.01', status: 'CLOSED', amounts: flat(25_000) },
  { account: '5.2.02', year: 2027, status: 'DRAFT', amounts: [...flat(1_400_000).slice(0, 5), 2_100_000, ...flat(1_500_000).slice(0, 5), 2_250_000], notes: 'Borrador presupuesto 2027' },
];

async function seedBudgets(ctx: DemoContext) {
  for (const def of BUDGETS) {
    const year = def.year ?? 2026;
    const current = def.revisions?.at(-1)?.amounts ?? def.amounts;
    const budget = await ctx.db.budget.create({
      data: {
        companyId: ctx.companyId,
        accountId: acc(ctx, def.account),
        fiscalYear: year,
        status: def.status,
        monthlyAmounts: current,
        totalAmount: sum(current),
        notes: def.notes ?? null,
        createdBy: ctx.userId,
        createdAt: d(year === 2027 ? '2026-12-14' : '2026-01-12'),
      },
      select: { id: true },
    });
    let previous = def.amounts;
    for (const rev of def.revisions ?? []) {
      await ctx.db.budgetRevision.create({
        data: {
          budgetId: budget.id,
          previousAmounts: previous,
          newAmounts: rev.amounts,
          previousTotal: sum(previous),
          newTotal: sum(rev.amounts),
          reason: rev.reason,
          createdBy: ctx.userId,
          createdAt: d(rev.date),
        },
      });
      previous = rev.amounts;
    }
  }
}

type Frequency = 'MONTHLY' | 'BIMONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL';

interface RecurringDef {
  name: string;
  description: string;
  frequency: Frequency;
  start: string;
  end?: string;
  /** Última generación y próxima (sin generar: next = start) */
  last?: string;
  next?: string;
  isActive?: boolean;
  /** [cuenta, debe, haber, detalle] */
  lines: [string, number, number, string][];
}

const RECURRING: RecurringDef[] = [
  {
    // Sus asientos generados están en accounting-entries.ts
    name: PARKING_RENT.name,
    description: 'Alquiler mensual de cocheras',
    frequency: 'MONTHLY',
    start: '2026-01-05',
    last: '2026-12-05',
    next: '2027-01-05',
    lines: [
      ['5.2.04', PARKING_RENT.amount, 0, 'Alquiler mensual de cocheras'],
      ['1.1.1.03', 0, PARKING_RENT.amount, 'Transferencia al locador'],
    ],
  },
  {
    // Vencida: aparece como pendiente de generar
    name: 'Mantenimiento de cuenta Banco Galicia',
    description: 'Comisión mensual por mantenimiento de cuenta',
    frequency: 'MONTHLY',
    start: '2026-12-15',
    lines: [
      ['5.4.01', 18_500, 0, 'Comisión de mantenimiento'],
      ['1.1.1.04', 0, 18_500, 'Débito en cuenta corriente'],
    ],
  },
  {
    name: 'Seguro integral de comercio',
    description: 'Cuota trimestral de la póliza integral',
    frequency: 'QUARTERLY',
    start: '2027-01-10',
    end: '2027-12-31',
    lines: [
      ['5.2.01', 210_000, 0, 'Seguro integral'],
      ['1.1.1.03', 0, 210_000, 'Débito automático aseguradora'],
    ],
  },
  {
    name: 'Renovación dominio y hosting',
    description: 'Servicio anual de dominio y hosting',
    frequency: 'ANNUAL',
    start: '2027-03-01',
    lines: [
      ['5.2.05', 96_000, 0, 'Dominio y hosting'],
      ['1.1.1.06', 0, 96_000, 'Pago con Mercado Pago'],
    ],
  },
  {
    name: 'Publicidad en revista del sector',
    description: 'Aviso bimestral (contrato finalizado)',
    frequency: 'BIMONTHLY',
    start: '2026-02-01',
    end: '2026-06-30',
    isActive: false,
    lines: [
      ['5.3.01', 45_000, 0, 'Aviso en revista'],
      ['1.1.1.01', 0, 45_000, 'Pago en efectivo'],
    ],
  },
];

async function seedRecurringEntries(ctx: DemoContext) {
  for (const def of RECURRING) {
    await ctx.db.recurringEntry.create({
      data: {
        companyId: ctx.companyId,
        name: def.name,
        description: def.description,
        frequency: def.frequency,
        startDate: d(def.start),
        endDate: def.end ? d(def.end) : null,
        lastGenerated: def.last ? d(def.last) : null,
        nextDueDate: d(def.next ?? def.start),
        isActive: def.isActive ?? true,
        createdBy: ctx.userId,
        lines: {
          create: def.lines.map(([account, debit, credit, description]) => ({
            accountId: acc(ctx, account),
            debit,
            credit,
            description,
          })),
        },
      },
    });
  }
}

/** Feriados de semana del segundo semestre 2026 (sin cotización) */
const HOLIDAYS = new Set(['2026-07-09', '2026-07-10', '2026-08-17', '2026-10-12', '2026-11-23', '2026-12-07', '2026-12-08']);

/** Cotización diaria USD y EUR (días hábiles, valores de ejemplo) */
async function seedExchangeRates(ctx: DemoContext) {
  const rows = [];
  const from = d('2026-07-01');
  const days = Math.round((ctx.today.getTime() - from.getTime()) / 86_400_000);
  for (let i = 0; i <= days; i++) {
    const date = new Date(from.getTime() + i * 86_400_000);
    const iso = date.toISOString().slice(0, 10);
    if ([0, 6].includes(date.getUTCDay()) || HOLIDAYS.has(iso)) continue;
    // Tendencia suave con oscilación determinística (mismo resultado en cada corrida)
    const usdSell = 1_490 + i * 0.75 + Math.sin(i / 6) * 9 + Math.sin(i * 1.7) * 3;
    const eurSell = usdSell * (1.165 + Math.sin(i / 19) * 0.012);
    for (const [currency, sell, spread] of [
      ['USD', usdSell, 0.034],
      ['EUR', eurSell, 0.058],
    ] as const) {
      const sellRate = Math.round(sell * 2) / 2;
      rows.push({
        companyId: ctx.companyId,
        currency,
        date,
        buyRate: Math.round(sellRate * (1 - spread) * 2) / 2,
        sellRate,
        source: 'BNA',
      });
    }
  }
  await ctx.db.exchangeRate.createMany({ data: rows, skipDuplicates: true });
}

/** Índice mensual (serie de ejemplo estilo IPC/FACPCE, no oficial) */
const INFLATION: Record<number, number[]> = {
  2025: [7864.13, 8052.99, 8353.32, 8585.61, 8714.49, 8855.57, 9023.97, 9193.25, 9384.09, 9603.86, 9841.39, 10114.98],
  2026: [10388.08, 10637.39, 10913.96, 11165, 11399.45, 11616.04, 11836.74, 12049.8, 12278.75, 12512.05, 12737.27],
};

async function seedInflationIndices(ctx: DemoContext) {
  await ctx.db.inflationIndex.createMany({
    data: Object.entries(INFLATION).flatMap(([year, values]) =>
      values.map((index, i) => ({ companyId: ctx.companyId, year: Number(year), month: i + 1, index }))
    ),
    skipDuplicates: true,
  });
}

/** Una plantilla por cada tipo de documento del enum */
async function seedDocumentTemplates(ctx: DemoContext) {
  const footer = 'Empresa Demo S.A. - Documento generado para demostración';
  const templates = [
    { documentType: 'SALES_INVOICE', theme: 'MODERN', primaryColor: '#1D4ED8', headerText: 'Materiales para la construcción', notesDefault: 'Los precios incluyen IVA salvo indicación en contrario.' },
    { documentType: 'QUOTE', theme: 'MODERN', primaryColor: '#1D4ED8', notesDefault: 'Presupuesto válido por 15 días. Sujeto a disponibilidad de stock.' },
    { documentType: 'DELIVERY_NOTE', theme: 'CLASSIC', primaryColor: '#334155', notesDefault: 'Controlar la mercadería al momento de la entrega.' },
    { documentType: 'RECEIPT', theme: 'MODERN', primaryColor: '#15803D' },
    { documentType: 'PAYMENT_ORDER', theme: 'CLASSIC', primaryColor: '#334155', showNotes: false },
    { documentType: 'PURCHASE_ORDER', theme: 'CLASSIC', primaryColor: '#B45309', notesDefault: 'Indicar el número de orden de compra en el remito y la factura.' },
    { documentType: 'PURCHASE_INVOICE', theme: 'MINIMAL' },
    { documentType: 'RECEIVING_NOTE', theme: 'MINIMAL' },
    { documentType: 'STOCK_TRANSFER', theme: 'MINIMAL', showIssuer: false, showWithholdings: false },
  ] as const;
  await ctx.db.documentTemplate.createMany({
    data: templates.map((t) => ({ companyId: ctx.companyId, footerText: footer, ...t })),
    skipDuplicates: true,
  });
}

export async function seedAccountingConfig(ctx: DemoContext) {
  await seedBudgets(ctx);
  await seedRecurringEntries(ctx);
  await seedExchangeRates(ctx);
  await seedInflationIndices(ctx);
  await seedDocumentTemplates(ctx);
}
