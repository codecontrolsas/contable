import { Prisma } from '@/generated/prisma/client';
import type { computeInvoiceAmounts } from './invoice-calculations';
import type { CreateInvoiceInput } from './types';

/** Importes de cabecera de una factura de venta, tal como se guardan. */
export interface SalesInvoiceAmountsData {
  subtotal: Prisma.Decimal;
  netTaxed: Prisma.Decimal;
  netNonTaxed: Prisma.Decimal;
  netExempt: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  total: Prisma.Decimal;
  globalDiscountPercent: Prisma.Decimal | null;
  globalDiscountAmount: Prisma.Decimal | null;
  currency: 'ARS' | 'USD';
  exchangeRate: Prisma.Decimal | null;
  foreignTotal: Prisma.Decimal | null;
  totalBeforeDiscount: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
}

/** Línea de una factura de venta, tal como se guarda. */
export interface SalesInvoiceLineData {
  productId: string;
  description: string;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  vatRate: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  total: Prisma.Decimal;
  discountPercent: Prisma.Decimal | null;
  discountAmount: Prisma.Decimal | null;
  quoteLineId: string | null;
}

const decimal = (value: number | null | undefined) => (value != null ? new Prisma.Decimal(value) : null);

/** Datos de importes que guardan createInvoice, updateInvoice y la carga desde archivo. */
export function invoiceAmountsRecord(
  input: Pick<CreateInvoiceInput, 'lines' | 'globalDiscountPercent'>,
  amounts: ReturnType<typeof computeInvoiceAmounts>,
): { header: SalesInvoiceAmountsData; lines: SalesInvoiceLineData[] } {
  const lines = input.lines.map((line, i) => {
    const lineAmounts = amounts.lines[i];
    return {
      productId: line.productId,
      description: line.description,
      quantity: new Prisma.Decimal(line.quantity),
      unitPrice: new Prisma.Decimal(lineAmounts.unitPrice),
      vatRate: new Prisma.Decimal(line.vatRate),
      vatAmount: new Prisma.Decimal(lineAmounts.vatAmount),
      subtotal: new Prisma.Decimal(lineAmounts.subtotal),
      total: new Prisma.Decimal(lineAmounts.total),
      discountPercent: decimal(line.discountPercent),
      discountAmount: decimal(lineAmounts.discountAmount),
      quoteLineId: line.quoteLineId,
    };
  });

  const header = {
    subtotal: new Prisma.Decimal(amounts.subtotal),
    netTaxed: new Prisma.Decimal(amounts.subtotal),
    netNonTaxed: new Prisma.Decimal(0),
    netExempt: new Prisma.Decimal(0),
    vatAmount: new Prisma.Decimal(amounts.vatAmount),
    total: new Prisma.Decimal(amounts.total),
    globalDiscountPercent: decimal(input.globalDiscountPercent),
    globalDiscountAmount: decimal(amounts.globalDiscountAmount),
    currency: amounts.currency,
    exchangeRate: decimal(amounts.exchangeRate),
    foreignTotal: decimal(amounts.foreignTotal),
    totalBeforeDiscount: new Prisma.Decimal(amounts.totalBeforeDiscount),
    discountTotal: new Prisma.Decimal(amounts.discountTotal),
  };

  return { header, lines };
}
