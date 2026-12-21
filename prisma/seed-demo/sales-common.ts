/**
 * Ventas (demo): estado compartido, stock y datos de padrón IIBB.
 * Los importes se calculan con las mismas funciones puras que usa la app.
 */
import type { StockMovementType } from '../../src/generated/prisma/enums';
import type { DemoContext, RefProduct } from './context';
import { d, r2 } from './context';

export type Customer = DemoContext['refs']['customers'][number];

/** Alícuotas del padrón IIBB (ARBA) por posición del cliente en masters.ts */
export const PADRON_BA: { customer: number; perception: number; retention: number }[] = [
  { customer: 0, perception: 3, retention: 1.75 },
  { customer: 1, perception: 2.5, retention: 1.75 },
  { customer: 2, perception: 0, retention: 0 },
  { customer: 6, perception: 3.5, retention: 2 },
];
/** Desde esta fecha la empresa actúa como agente de percepción (vigencia del padrón) */
export const PADRON_FROM = d('2026-10-01');
const PADRON_TO = d('2026-12-31');

export interface InvoiceRef {
  id: string;
  fullNumber: string;
  customer: Customer;
  subtotal: number;
  total: number;
  /** Saldo: total - cobros confirmados - NC aplicadas */
  pending: number;
}

export interface QuoteLineRef {
  id: string;
  product: RefProduct;
  billingMode: 'FIXED' | 'CONSUMPTION';
  quantity: number;
  unitPrice: number;
  discountPercent: number | null;
  invoicedQty: number;
}

export interface QuoteRef {
  id: string;
  number: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'COMPLETED';
  version: number;
  lines: QuoteLineRef[];
}

export class SalesSeed {
  private stock = new Map<string, number>();
  private counters = new Map<string, number>();
  /** Efectivo en Caja Principal (arranca con el saldo del asiento de apertura) */
  cashBalance = 350_000;

  constructor(readonly ctx: DemoContext) {}

  /** Próximo número correlativo de una serie */
  next(series: string): number {
    const n = (this.counters.get(series) ?? 0) + 1;
    this.counters.set(series, n);
    return n;
  }

  product(code: string): RefProduct {
    const p = this.ctx.refs.products.find((x) => x.code === code);
    if (!p) throw new Error(`Producto ${code} no existe en masters.ts`);
    return p;
  }

  warehouse(code: string) {
    const w = this.ctx.refs.warehouses.find((x) => x.code === code);
    if (!w) throw new Error(`Depósito ${code} no existe en masters.ts`);
    return w;
  }

  bank(name: string) {
    const b = this.ctx.refs.bankAccounts.find((x) => x.bankName === name);
    if (!b) throw new Error(`Banco ${name} no existe en masters.ts`);
    return b;
  }

  /** Precio neto según la lista del cliente (masters: Mayorista para i % 3 === 0) */
  listPrice(customer: Customer | null, product: RefProduct): number {
    const wholesale = customer !== null && this.ctx.refs.customers.indexOf(customer) % 3 === 0;
    return wholesale ? r2(product.salePrice * 0.9) : product.salePrice;
  }

  /** Movimiento de stock con signo (+ entrada, - salida) y saldo del depósito */
  async moveStock(m: {
    warehouse: string;
    product: RefProduct;
    type: StockMovementType;
    quantity: number;
    date: Date;
    notes: string;
    referenceType?: string;
    referenceId?: string;
  }) {
    if (m.product.type !== 'PRODUCT') return;
    const { db, companyId, userId } = this.ctx;
    const warehouseId = this.warehouse(m.warehouse).id;
    const key = `${m.warehouse}/${m.product.code}`;
    const balance = (this.stock.get(key) ?? 0) + m.quantity;
    if (balance < 0) throw new Error(`Stock negativo en ${key}: ${balance}`);
    this.stock.set(key, balance);

    await db.stockMovement.create({
      data: {
        companyId,
        warehouseId,
        productId: m.product.id,
        type: m.type,
        quantity: m.quantity,
        referenceType: m.referenceType ?? null,
        referenceId: m.referenceId ?? null,
        notes: m.notes,
        date: m.date,
        createdBy: userId,
        createdAt: m.date,
      },
    });
    await db.warehouseStock.upsert({
      where: { warehouseId_productId: { warehouseId, productId: m.product.id } },
      update: { quantity: { increment: m.quantity }, availableQty: { increment: m.quantity } },
      create: { warehouseId, productId: m.product.id, quantity: m.quantity, availableQty: m.quantity },
    });
  }

  async transfer(t: { date: Date; from: string; to: string; notes: string; lines: [code: string, qty: number][] }) {
    const { db, companyId, userId } = this.ctx;
    const source = this.warehouse(t.from);
    const destination = this.warehouse(t.to);
    const transferNumber = `TR-${String(this.next('transfer')).padStart(5, '0')}`;
    const transfer = await db.stockTransfer.create({
      data: {
        companyId,
        transferNumber,
        sourceWarehouseId: source.id,
        destinationWarehouseId: destination.id,
        date: t.date,
        notes: t.notes,
        createdBy: userId,
        createdAt: t.date,
        lines: { create: t.lines.map(([code, quantity]) => ({ productId: this.product(code).id, quantity })) },
      },
      select: { id: true },
    });
    for (const [code, quantity] of t.lines) {
      const product = this.product(code);
      const ref = { product, date: t.date, referenceType: 'transfer', referenceId: transfer.id };
      await this.moveStock({
        ...ref,
        warehouse: t.from,
        type: 'TRANSFER_OUT',
        quantity: -quantity,
        notes: `${transferNumber} → ${destination.name} (${code})`,
      });
      await this.moveStock({
        ...ref,
        warehouse: t.to,
        type: 'TRANSFER_IN',
        quantity,
        notes: `${transferNumber} ← ${source.name} (${code})`,
      });
    }
  }
}

/** Inventario inicial [código, Central, Quilmes]: a costo suma los 6.400.000 de Mercaderías del asiento de apertura */
const INITIAL_STOCK: [string, number, number][] = [
  ['PRD-001', 58, 6],
  ['PRD-002', 38, 4],
  ['PRD-003', 26, 4],
  ['PRD-004', 8, 2],
  ['PRD-005', 24, 4],
  ['PRD-006', 22, 5],
  ['PRD-007', 7, 2],
  ['PRD-008', 3, 1],
  ['PRD-009', 20, 5],
  ['PRD-010', 45, 10],
  ['PRD-011', 26, 6],
  ['PRD-012', 5, 2],
];

export async function seedInitialStock(s: SalesSeed) {
  for (const [code, central, branch] of INITIAL_STOCK) {
    for (const [warehouse, quantity] of [['DEP-01', central], ['DEP-02', branch]] as const) {
      await s.moveStock({
        warehouse,
        product: s.product(code),
        type: 'ADJUSTMENT',
        quantity,
        date: d('2026-07-01'),
        notes: 'Inventario inicial',
        referenceType: 'entry',
      });
    }
  }
}

export async function seedPadrons(s: SalesSeed) {
  const { db, companyId, refs } = s.ctx;
  const nextQuarter = { validFrom: d('2027-01-01'), validTo: d('2027-03-31') };
  for (const p of PADRON_BA) {
    const taxId = refs.customers[p.customer].taxId;
    if (!taxId) continue;
    const common = {
      companyId,
      taxId,
      tax: 'IIBB' as const,
      jurisdiction: 'Buenos Aires',
      perceptionRate: p.perception,
      retentionRate: p.retention,
    };
    await db.taxRatePadron.create({ data: { ...common, validFrom: PADRON_FROM, validTo: PADRON_TO } });
    // Padrón del trimestre siguiente, ya publicado
    if (p.customer < 2) await db.taxRatePadron.create({ data: { ...common, ...nextQuarter } });
  }
  const caba = refs.customers[6].taxId;
  if (caba) {
    await db.taxRatePadron.create({
      data: {
        companyId,
        taxId: caba,
        tax: 'IIBB',
        jurisdiction: 'CABA',
        perceptionRate: 2,
        retentionRate: 1.5,
        validFrom: PADRON_FROM,
        validTo: PADRON_TO,
      },
    });
  }
}
