import { z } from 'zod';
import { normalizeCuit } from '@/shared/lib/document-ai/normalize';
import { toFiscalDate } from '@/shared/utils/fiscal-date';

// Schema para línea de factura
export const invoiceLineSchema = z.object({
  productId: z.string().uuid('Producto inválido'),
  description: z.string().min(1, 'La descripción es requerida'),
  quantity: z
    .string()
    .min(1, 'La cantidad es requerida')
    .regex(/^\d+(\.\d{1,3})?$/, 'Cantidad inválida'),
  unitPrice: z
    .string()
    .min(1, 'El precio es requerido')
    .regex(/^\d+(\.\d{1,2})?$/, 'Precio inválido'),
  vatRate: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Alícuota de IVA inválida'),
  discountPercent: z.string().optional(),
  discountAmount: z.string().optional(),
  // Línea de presupuesto de la que viene (vacío si se cargó a mano)
  quoteLineId: z.string().uuid().optional().or(z.literal('')),
});

// Schema para formulario de factura
export const invoiceFormSchema = z.object({
  customerId: z.string().uuid('Cliente inválido'),
  pointOfSaleId: z.string().uuid('Punto de venta inválido'),
  voucherType: z.enum([
    'FACTURA_A',
    'FACTURA_B',
    'FACTURA_C',
    'NOTA_CREDITO_A',
    'NOTA_CREDITO_B',
    'NOTA_CREDITO_C',
    'NOTA_DEBITO_A',
    'NOTA_DEBITO_B',
    'NOTA_DEBITO_C',
    'RECIBO',
  ]),
  originalInvoiceId: z.string().uuid().optional().or(z.literal('')),
  issueDate: z.date({ message: 'La fecha de emisión es requerida' }),
  dueDate: z.date().optional(),
  notes: z.string().optional(),
  internalNotes: z.string().optional(),
  globalDiscountPercent: z.string().optional(),
  globalDiscountAmount: z.string().optional(),
  // Moneda de referencia: con USD los precios se cargan en dólares y se convierten al TC de emisión
  currency: z.enum(['ARS', 'USD']),
  exchangeRate: z.string().optional(),
  lines: z.array(invoiceLineSchema).min(1, 'Debe agregar al menos una línea'),
  // Factura ya emitida (solo en ese modo; en la carga manual quedan sin definir). El servidor las
  // vuelve a validar con createIssuedInvoiceSchema.
  issuedNumber: z.string().regex(/^\d{1,8}$/, 'Ingresá el número del comprobante').optional(),
  cae: z.string().regex(/^(\d{14})?$/, 'El CAE tiene 14 dígitos').optional(),
  caeExpiryDate: z.date().optional(),
  printedTotal: z.string().optional(),
}).refine((data) => data.currency === 'ARS' || parseFloat(data.exchangeRate ?? '') > 0, {
  message: 'Ingresá el tipo de cambio',
  path: ['exchangeRate'],
}).refine((data) => !data.cae || data.caeExpiryDate !== undefined, {
  message: 'Cargá el vencimiento del CAE',
  path: ['caeExpiryDate'],
});

export type InvoiceFormInput = z.infer<typeof invoiceFormSchema>;

// Schema para creación con transformación
export const createInvoiceSchema = z.object({
  customerId: z.string().uuid('Cliente inválido'),
  pointOfSaleId: z.string().uuid('Punto de venta inválido'),
  voucherType: z.enum([
    'FACTURA_A',
    'FACTURA_B',
    'FACTURA_C',
    'NOTA_CREDITO_A',
    'NOTA_CREDITO_B',
    'NOTA_CREDITO_C',
    'NOTA_DEBITO_A',
    'NOTA_DEBITO_B',
    'NOTA_DEBITO_C',
    'RECIBO',
  ]),
  originalInvoiceId: z.string().uuid().optional().or(z.literal('')),
  // Fecha fiscal: mediodía local del día (createInvoice, updateInvoice y facturas ya emitidas)
  issueDate: z.coerce.date().transform((date) => toFiscalDate(date)),
  dueDate: z.coerce.date().optional(),
  notes: z.string().optional(),
  internalNotes: z.string().optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid(),
        description: z.string().min(1),
        quantity: z
          .string()
          .transform((val) => parseFloat(val))
          .pipe(z.number().positive()),
        unitPrice: z
          .string()
          .transform((val) => parseFloat(val))
          .pipe(z.number().nonnegative()),
        vatRate: z
          .string()
          .transform((val) => parseFloat(val))
          .pipe(z.number().min(0).max(100)),
        discountPercent: z.string().optional()
          .transform((val) => (val ? parseFloat(val) : null))
          .pipe(z.number().min(0).max(100).nullable()),
        discountAmount: z.string().optional()
          .transform((val) => (val ? parseFloat(val) : null))
          .pipe(z.number().nonnegative().nullable()),
        quoteLineId: z.string().uuid().optional().or(z.literal(''))
          .transform((val) => val || null),
      })
    )
    .min(1),
  globalDiscountPercent: z.string().optional()
    .transform((val) => (val ? parseFloat(val) : null))
    .pipe(z.number().min(0).max(100).nullable()),
  globalDiscountAmount: z.string().optional()
    .transform((val) => (val ? parseFloat(val) : null))
    .pipe(z.number().nonnegative().nullable()),
  currency: z.enum(['ARS', 'USD']).default('ARS'),
  exchangeRate: z.string().optional()
    .transform((val) => (val ? parseFloat(val) : null))
    .pipe(z.number().positive('El tipo de cambio debe ser mayor a 0').nullable()),
}).refine((data) => data.currency === 'ARS' || data.exchangeRate != null, {
  message: 'Ingresá el tipo de cambio',
  path: ['exchangeRate'],
});

// Tipos de voucher labels
export const VOUCHER_TYPE_LABELS = {
  FACTURA_A: 'Factura A',
  FACTURA_B: 'Factura B',
  FACTURA_C: 'Factura C',
  NOTA_CREDITO_A: 'Nota de Crédito A',
  NOTA_CREDITO_B: 'Nota de Crédito B',
  NOTA_CREDITO_C: 'Nota de Crédito C',
  NOTA_DEBITO_A: 'Nota de Débito A',
  NOTA_DEBITO_B: 'Nota de Débito B',
  NOTA_DEBITO_C: 'Nota de Débito C',
  RECIBO: 'Recibo',
} as const;

// Estados de factura labels
export const INVOICE_STATUS_LABELS = {
  DRAFT: 'Borrador',
  CONFIRMED: 'Confirmada',
  PAID: 'Cobrada',
  PARTIAL_PAID: 'Parcialmente Cobrada',
  CANCELLED: 'Anulada',
} as const;

// Factura de venta ya emitida (número, CAE y vencimiento vienen del archivo)
export const createIssuedInvoiceSchema = createInvoiceSchema
  .safeExtend({
    number: z.coerce.number().int().min(1).max(99999999),
    cae: z.string().regex(/^\d{14}$/, 'El CAE tiene 14 dígitos').nullable(),
    caeExpiryDate: z.coerce.date().nullable(),
    printedTotal: z.coerce.number().nullable(),
  })
  .refine((data) => (data.cae === null) === (data.caeExpiryDate === null), {
    message: 'Cargá el vencimiento del CAE',
    path: ['caeExpiryDate'],
  });

export type CreateIssuedInvoiceInput = z.infer<typeof createIssuedInvoiceSchema>;

// Cliente leído de una factura: CUIT vacío o de 11 dígitos con verificador válido
export const newCustomerSchema = z.object({
  name: z.string().trim().min(1, 'Ingresá el nombre'),
  taxId: z
    .string()
    .trim()
    .refine((value) => value === '' || normalizeCuit(value) !== null, 'El CUIT no es válido'),
  taxCondition: z.enum(['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTISTA', 'EXENTO', 'CONSUMIDOR_FINAL']),
});
