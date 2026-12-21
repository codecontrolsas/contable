import { z } from 'zod';
import type {
  InvoiceLineType,
  PerceptionType,
  PurchaseInvoiceStatus,
  VoucherType,
} from '@/generated/prisma/enums';

// ============================================
// CONSTANTES - Etiquetas para UI
// ============================================

export const PURCHASE_INVOICE_STATUS_LABELS: Record<PurchaseInvoiceStatus, string> = {
  DRAFT: 'Borrador',
  CONFIRMED: 'Confirmada',
  PAID: 'Pagada',
  PARTIAL_PAID: 'Parcialmente pagada',
  CANCELLED: 'Anulada',
};

export const VOUCHER_TYPE_LABELS: Partial<Record<VoucherType, string>> = {
  FACTURA_A: 'Factura A',
  FACTURA_B: 'Factura B',
  FACTURA_C: 'Factura C',
  NOTA_CREDITO_A: 'Nota de Crédito A',
  NOTA_CREDITO_B: 'Nota de Crédito B',
  NOTA_CREDITO_C: 'Nota de Crédito C',
  NOTA_DEBITO_A: 'Nota de Débito A',
  NOTA_DEBITO_B: 'Nota de Débito B',
  NOTA_DEBITO_C: 'Nota de Débito C',
};

export const LINE_TYPE_LABELS: Record<InvoiceLineType, string> = {
  TAXED: 'Gravado',
  NON_TAXED: 'No gravado',
  EXEMPT: 'Exento',
};

export const PERCEPTION_TYPE_LABELS: Record<PerceptionType, string> = {
  IVA: 'IVA',
  IIBB: 'IIBB',
  MUNICIPAL: 'Municipal',
};

// ============================================
// SCHEMAS ZOD
// ============================================

// Schema para línea de factura de compra
export const purchaseInvoiceLineSchema = z.object({
  productId: z.string().uuid().optional(), // Opcional si es un gasto no inventariable
  description: z.string().min(1, 'La descripción es requerida'),
  quantity: z.string().regex(/^\d+(\.\d{1,3})?$/, 'Cantidad inválida'),
  unitCost: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Costo unitario inválido'),
  vatRate: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Alícuota de IVA inválida'),
  lineType: z.enum(['TAXED', 'NON_TAXED', 'EXEMPT']),
  printedSubtotal: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Importe impreso inválido').optional(),
  printedVatAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, 'IVA impreso inválido').optional(),
  purchaseOrderLineId: z.string().uuid().optional().or(z.literal('')),
});

// Schema para una percepción sufrida en la factura
export const purchaseInvoicePerceptionSchema = z.object({
  type: z.enum(['IVA', 'IIBB', 'MUNICIPAL']),
  jurisdiction: z.string().optional(),
  rate: z.string().regex(/^\d+(\.\d{1,3})?$/, 'Alícuota inválida'),
  baseAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Base imponible inválida'),
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Importe inválido')
    .refine((v) => parseFloat(v) > 0, 'El importe debe ser mayor a 0'),
});

/**
 * Normaliza el punto de venta: quita ceros a la izquierda y completa a 4 dígitos.
 * '00003' → '0003'; '12345' → '12345'.
 */
export function normalizePointOfSale(value: string): string {
  return value.replace(/^0+/, '').padStart(4, '0');
}

// Schema para crear/editar factura de compra
export const purchaseInvoiceFormSchema = z.object({
  supplierId: z.string().uuid('Selecciona un proveedor'),
  voucherType: z.string().min(1, 'Selecciona un tipo de comprobante'),
  pointOfSale: z.string().regex(/^\d{4,5}$/, 'Punto de venta debe ser de 4 o 5 dígitos (ej: 0001)'),
  number: z.string().regex(/^\d{8}$/, 'Número debe ser 8 dígitos (ej: 00000123)'),
  originalInvoiceId: z.string().uuid().optional().or(z.literal('')),
  purchaseOrderId: z.string().uuid().optional().or(z.literal('')),
  issueDate: z.date({ message: 'La fecha de emisión es requerida' }),
  dueDate: z.date().optional(),
  cae: z.string().optional(),
  notes: z.string().optional(),
  lines: z
    .array(purchaseInvoiceLineSchema)
    .min(1, 'Debe agregar al menos una línea'),
  perceptions: z.array(purchaseInvoicePerceptionSchema),
  printedTotal: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Total impreso inválido').optional(),
  untypedTaxes: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Importe inválido').optional().or(z.literal('')),
});

export type PurchaseInvoiceFormInput = z.infer<typeof purchaseInvoiceFormSchema>;
export type PurchaseInvoicePerceptionInput = z.infer<typeof purchaseInvoicePerceptionSchema>;
export type PurchaseInvoiceLineInput = z.infer<typeof purchaseInvoiceLineSchema>;
