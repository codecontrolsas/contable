/**
 * Contexto compartido del seed de demo.
 * Cada dominio recibe el ctx, agrega sus referencias y usa postEntry() para asientos.
 */
import type { PrismaClient } from '../../src/generated/prisma/client';

export type Db = PrismaClient;

/** Fecha a mediodía UTC (evita corrimientos de día por zona horaria). Formato YYYY-MM-DD */
export function d(iso: string): Date {
  return new Date(`${iso}T12:00:00.000Z`);
}

/** Redondeo a 2 decimales */
export function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface EntryLineInput {
  /** Código de cuenta del plan (ej: '1.1.1.01') */
  account: string;
  debit?: number;
  credit?: number;
  description?: string;
  customerId?: string | null;
  supplierId?: string | null;
  costCenterId?: string | null;
}

export interface EntryInput {
  date: Date;
  description: string;
  lines: EntryLineInput[];
  /** POSTED por defecto */
  status?: 'DRAFT' | 'POSTED' | 'REVERSED';
  /** Tipo de período (MONTHLY por defecto; OPENING para apertura) */
  periodType?: 'MONTHLY' | 'OPENING' | 'CLOSING' | 'ADJUSTMENT';
}

export interface DemoContext {
  db: Db;
  companyId: string;
  /** Usuario (better-auth user.id) usado en createdBy/postedBy */
  userId: string;
  /** Hoy para la demo (fechas de documentos <= hoy) */
  today: Date;
  /** Cuentas por código -> id */
  accounts: Record<string, string>;
  /** Centros de costo por nombre -> id */
  costCenters: Record<string, string>;
  fiscalYears: { id: string; number: number; start: Date; end: Date; isClosed: boolean }[];
  /** Período por clave 'YYYY-MM' (MONTHLY) o 'YYYY-OPENING' */
  periods: Record<string, string>;
  /** Registra un asiento balanceado y devuelve su id */
  postEntry: (input: EntryInput) => Promise<string>;
  /** Referencias que cada dominio deja para los siguientes (clientes, productos, etc.) */
  refs: DemoRefs;
}

export interface RefProduct {
  id: string;
  code: string;
  name: string;
  type: 'PRODUCT' | 'SERVICE';
  costPrice: number;
  salePrice: number;
  vatRate: number;
}

/** Referencias creadas por masters.ts y disponibles para los dominios siguientes */
export interface DemoRefs {
  customers: { id: string; name: string; taxId: string | null; taxCondition: string; paymentTermDays: number }[];
  suppliers: { id: string; code: string; name: string; taxId: string; taxCondition: string; paymentTermDays: number }[];
  products: RefProduct[];
  warehouses: { id: string; code: string; name: string }[];
  priceLists: { id: string; name: string; isDefault: boolean }[];
  /** Cuentas bancarias con su cuenta contable (código del plan) */
  bankAccounts: { id: string; bankName: string; accountCode: string; currency: string }[];
  cashRegisters: { id: string; code: string; name: string; accountCode: string }[];
  cards: { id: string; name: string; cardType: 'DEBIT' | 'CREDIT' }[];
  partners: { id: string; name: string }[];
  withholdingRegimes: { id: string; tax: 'IVA' | 'GANANCIAS' | 'IIBB' | 'SUSS'; name: string; rate: number; accountCode: string }[];
  expenseCategories: { id: string; name: string }[];
  salesPoints: { id: string; number: number; name: string }[];
  /** Cheques de terceros recibidos en cobranzas (los crea sales.ts, puede usarlos purchases.ts) */
  receivedChecks: { id: string; amount: number; status: string }[];
}

export function emptyRefs(): DemoRefs {
  return {
    customers: [],
    suppliers: [],
    products: [],
    warehouses: [],
    priceLists: [],
    bankAccounts: [],
    cashRegisters: [],
    cards: [],
    partners: [],
    withholdingRegimes: [],
    expenseCategories: [],
    salesPoints: [],
    receivedChecks: [],
  };
}

export function acc(ctx: DemoContext, code: string): string {
  const id = ctx.accounts[code];
  if (!id) throw new Error(`Cuenta ${code} no existe en el plan de demo`);
  return id;
}

/**
 * Crea el postEntry ligado al ctx: numera correlativamente, asigna ejercicio y período,
 * valida que Debe = Haber y actualiza lastEntryNumber en accounting_settings.
 */
export function makePostEntry(ctx: Omit<DemoContext, 'postEntry'>, startNumber: number) {
  let next = startNumber;
  return async (input: EntryInput): Promise<string> => {
    const lines = input.lines.filter((l) => r2(l.debit ?? 0) !== 0 || r2(l.credit ?? 0) !== 0);
    const debit = r2(lines.reduce((s, l) => s + (l.debit ?? 0), 0));
    const credit = r2(lines.reduce((s, l) => s + (l.credit ?? 0), 0));
    if (debit !== credit || debit === 0) {
      throw new Error(`Asiento desbalanceado "${input.description}": Debe ${debit} / Haber ${credit}`);
    }
    const fy = ctx.fiscalYears.find((f) => input.date >= f.start && input.date <= f.end);
    if (!fy) throw new Error(`Sin ejercicio para ${input.date.toISOString()}`);
    const y = input.date.getUTCFullYear();
    const m = String(input.date.getUTCMonth() + 1).padStart(2, '0');
    const periodType = input.periodType ?? 'MONTHLY';
    const periodId = periodType === 'OPENING' ? ctx.periods[`${y}-OPENING`] : ctx.periods[`${y}-${m}`];

    const number = next++;
    const status = input.status ?? 'POSTED';
    const entry = await ctx.db.journalEntry.create({
      data: {
        companyId: ctx.companyId,
        number,
        date: input.date,
        description: input.description,
        status,
        postDate: status === 'DRAFT' ? null : input.date,
        fiscalYearId: fy.id,
        periodId: periodId ?? null,
        createdBy: ctx.userId,
        lines: {
          create: lines.map((l) => ({
            accountId: acc(ctx as DemoContext, l.account),
            description: l.description ?? null,
            debit: r2(l.debit ?? 0),
            credit: r2(l.credit ?? 0),
            customerId: l.customerId ?? null,
            supplierId: l.supplierId ?? null,
            costCenterId: l.costCenterId ?? null,
          })),
        },
      },
      select: { id: true },
    });
    await ctx.db.accountingSettings.update({
      where: { companyId: ctx.companyId },
      data: { lastEntryNumber: number },
    });
    return entry.id;
  };
}
