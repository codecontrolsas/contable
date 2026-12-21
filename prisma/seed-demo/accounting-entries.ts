/**
 * Asientos manuales del ejercicio 2026: sueldos, cargas sociales, cocheras, préstamo,
 * intereses, borradores y un asiento anulado con su reversión.
 */
import type { DatedTask } from './accounting-shared';
import { bankMovement, dayOf, monthEnd } from './accounting-shared';
import type { DemoContext, EntryLineInput } from './context';
import { d, r2 } from './context';

const NACION = '1.1.1.03';
const GALICIA = '1.1.1.04';

/** Sueldo bruto mensual total, enero a noviembre 2026 */
const GROSS = [1_050_000, 1_050_000, 1_095_000, 1_095_000, 1_140_000, 1_140_000, 1_190_000, 1_190_000, 1_235_000, 1_235_000, 1_280_000];
const DEDUCTIONS = 0.17; // aportes del empleado
const CONTRIBUTIONS = 0.264; // contribuciones patronales
/** Reparto del costo laboral por centro de costo */
const PAYROLL_SPLIT = [
  ['Administración', 0.6],
  ['Comercial', 0.4],
] as const;

/** Alquiler mensual de cocheras (lo genera la plantilla recurrente del mismo nombre) */
export const PARKING_RENT = { name: 'Alquiler de cocheras', amount: 180_000 };

/** Préstamo Banco Nación: sistema alemán, 48 cuotas, TNA 30% */
const LOAN = { principal: 24_000_000, installment: 500_000, monthlyRate: 0.025 };

function payrollLines(ctx: DemoContext, gross: number) {
  const contributions = r2(gross * CONTRIBUTIONS);
  const deductions = r2(gross * DEDUCTIONS);
  const lines: EntryLineInput[] = [];
  for (const [account, total, label] of [
    ['5.2.02', gross, 'Sueldos brutos'],
    ['5.2.03', contributions, 'Contribuciones patronales'],
  ] as const) {
    let assigned = 0;
    PAYROLL_SPLIT.forEach(([cc, share], i) => {
      const debit = i === PAYROLL_SPLIT.length - 1 ? r2(total - assigned) : r2(total * share);
      assigned = r2(assigned + debit);
      lines.push({ account, debit, description: `${label} - ${cc}`, costCenterId: ctx.costCenters[cc] });
    });
  }
  const net = r2(gross - deductions);
  const social = r2(deductions + contributions);
  lines.push(
    { account: '2.1.3.01', credit: net, description: 'Sueldos netos a pagar' },
    { account: '2.1.3.02', credit: social, description: 'Aportes y contribuciones F.931' }
  );
  return { lines, net, social };
}

export function manualEntryTasks(ctx: DemoContext): DatedTask[] {
  const tasks: DatedTask[] = [];
  const add = (date: string, run: () => Promise<void>) => tasks.push({ date, run });

  // Sueldos: devengamiento a fin de mes, pago de netos el 5 y F.931 el 11 del mes siguiente
  GROSS.forEach((base, i) => {
    const month = i + 1;
    const label = `${String(month).padStart(2, '0')}/2026`;
    const gross = month === 6 ? r2(base * 1.5) : base; // junio incluye el SAC
    const { lines, net, social } = payrollLines(ctx, gross);
    const accrual = monthEnd(2026, month);
    add(accrual, async () => {
      await ctx.postEntry({
        date: d(accrual),
        description: `Devengamiento sueldos y cargas sociales ${label}${month === 6 ? ' (incluye SAC 1° semestre)' : ''}`,
        lines,
      });
    });
    const payDate = dayOf(2026, month + 1, 5);
    add(payDate, async () => {
      const description = `Pago de sueldos ${label}`;
      await ctx.postEntry({
        date: d(payDate),
        description,
        lines: [
          { account: '2.1.3.01', debit: net, description },
          { account: NACION, credit: net, description: 'Transferencia de haberes' },
        ],
      });
      await bankMovement(ctx, { accountCode: NACION, type: 'TRANSFER_OUT', amount: net, date: payDate, description, reference: `HAB-${label}` });
    });
    const f931Date = dayOf(2026, month + 1, 11);
    add(f931Date, async () => {
      const description = `Pago F.931 cargas sociales ${label}`;
      await ctx.postEntry({
        date: d(f931Date),
        description,
        lines: [
          { account: '2.1.3.02', debit: social, description },
          { account: NACION, credit: social, description: 'VEP F.931' },
        ],
      });
      await bankMovement(ctx, { accountCode: NACION, type: 'DEBIT', amount: social, date: f931Date, description, reference: `VEP-931-${label}` });
    });
  });

  // Cocheras: asientos generados mes a mes desde la plantilla recurrente
  for (let month = 1; month <= 12; month++) {
    const date = dayOf(2026, month, 5);
    add(date, async () => {
      const description = `${PARKING_RENT.name} - ${String(month).padStart(2, '0')}/2026`;
      await ctx.postEntry({
        date: d(date),
        description,
        lines: [
          { account: '5.2.04', debit: PARKING_RENT.amount, description: 'Alquiler mensual de cocheras' },
          { account: NACION, credit: PARKING_RENT.amount, description: 'Transferencia al locador' },
        ],
      });
      await bankMovement(ctx, { accountCode: NACION, type: 'TRANSFER_OUT', amount: PARKING_RENT.amount, date, description });
    });
  }

  // Préstamo bancario y sus cuotas (marzo a diciembre)
  add('2026-02-10', async () => {
    const description = 'Acreditación préstamo Banco Nación - capital de trabajo';
    await ctx.postEntry({
      date: d('2026-02-10'),
      description,
      lines: [
        { account: NACION, debit: LOAN.principal, description: 'Acreditación en cuenta corriente' },
        { account: '2.1.4.02', credit: LOAN.principal, description: 'Préstamo a 48 cuotas - TNA 30%' },
      ],
    });
    await bankMovement(ctx, { accountCode: NACION, type: 'DEPOSIT', amount: LOAN.principal, date: '2026-02-10', description, reference: 'PREST-004512' });
  });
  for (let n = 1; n <= 10; n++) {
    const date = dayOf(2026, n + 2, 10);
    const interest = r2((LOAN.principal - LOAN.installment * (n - 1)) * LOAN.monthlyRate);
    add(date, async () => {
      const description = `Cuota ${n}/48 préstamo Banco Nación`;
      const total = r2(LOAN.installment + interest);
      await ctx.postEntry({
        date: d(date),
        description,
        lines: [
          { account: '2.1.4.02', debit: LOAN.installment, description: 'Amortización de capital' },
          { account: '5.4.02', debit: interest, description: 'Intereses del período' },
          { account: NACION, credit: total, description: 'Débito automático' },
        ],
      });
      await bankMovement(ctx, { accountCode: NACION, type: 'DEBIT', amount: total, date, description, reference: 'PREST-004512' });
    });
  }

  // Intereses ganados (trimestrales)
  for (const [date, amount] of [
    ['2026-03-31', 38_500],
    ['2026-06-30', 42_300],
    ['2026-09-30', 47_900],
  ] as const) {
    add(date, async () => {
      const description = 'Intereses ganados cuenta remunerada Banco Galicia';
      await ctx.postEntry({
        date: d(date),
        description,
        lines: [
          { account: GALICIA, debit: amount, description },
          { account: '4.2.02', credit: amount, description },
        ],
      });
      await bankMovement(ctx, { accountCode: GALICIA, type: 'INTEREST', amount, date, description });
    });
  }

  // Asiento cargado por duplicado y su anulación (como reverseJournalEntry de la app)
  const wrongLines = [
    { account: '5.2.03', amount: 84_000, side: 'debit', description: 'Ajuste contribuciones patronales' },
    { account: '2.1.3.02', amount: 84_000, side: 'credit', description: 'Ajuste F.931 a pagar' },
  ] as const;
  let wrong: { id: string; number: number } | null = null;
  const wrongDescription = 'Ajuste cargas sociales octubre (cargado por duplicado)';
  add('2026-11-27', async () => {
    const id = await ctx.postEntry({
      date: d('2026-11-27'),
      description: wrongDescription,
      lines: wrongLines.map((l) => ({
        account: l.account,
        description: l.description,
        [l.side]: l.amount,
        costCenterId: l.account === '5.2.03' ? ctx.costCenters['Administración'] : null,
      })),
    });
    wrong = await ctx.db.journalEntry.findUniqueOrThrow({ where: { id }, select: { id: true, number: true } });
  });
  add('2026-12-04', async () => {
    if (!wrong) throw new Error('Falta el asiento a anular');
    const reversalId = await ctx.postEntry({
      date: d('2026-12-04'),
      description: `Anulación del asiento N° ${wrong.number} - ${wrongDescription}`,
      status: 'DRAFT',
      // La app invierte Debe/Haber y no copia auxiliares
      lines: wrongLines.map((l) => ({
        account: l.account,
        description: l.description,
        [l.side === 'debit' ? 'credit' : 'debit']: l.amount,
      })),
    });
    // Se registra al vincularlo: un trigger impide modificar asientos ya registrados
    await ctx.db.journalEntry.update({
      where: { id: reversalId },
      data: { originalEntryId: wrong.id, status: 'POSTED', postDate: d('2026-12-04') },
    });
    await ctx.db.journalEntry.update({
      where: { id: wrong.id },
      data: { status: 'REVERSED', reversalEntryId: reversalId, reversedBy: ctx.userId, reversedAt: d('2026-12-04') },
    });
  });

  // Borradores pendientes de registrar
  add('2026-12-18', async () => {
    const supplier = ctx.refs.suppliers.find((s) => s.code === 'PROV-006');
    await ctx.postEntry({
      date: d('2026-12-18'),
      description: 'Provisión honorarios auditoría balance 2026',
      status: 'DRAFT',
      lines: [
        { account: '5.2.06', debit: 320_000, description: 'Honorarios auditoría' },
        { account: '2.1.1.01', credit: 320_000, description: 'A facturar por el estudio', supplierId: supplier?.id },
      ],
    });
  });
  add('2026-12-21', async () => {
    await ctx.postEntry({
      date: d('2026-12-21'),
      description: 'Devengamiento sueldos y cargas sociales 12/2026 (incluye SAC 2° semestre) - a revisar',
      status: 'DRAFT',
      lines: payrollLines(ctx, r2(1_280_000 * 1.5)).lines,
    });
    await ctx.postEntry({
      date: d('2026-12-21'),
      description: 'Reclasificación de gastos generales a publicidad',
      status: 'DRAFT',
      lines: [
        { account: '5.3.01', debit: 65_000, description: 'Folletería y cartelería' },
        { account: '5.2.01', credit: 65_000, description: 'Reclasificación', costCenterId: ctx.costCenters['Comercial'] },
      ],
    });
  });

  return tasks;
}
