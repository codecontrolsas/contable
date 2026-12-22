/**
 * Tipos para generación de PDFs de facturas
 */
import type { ThemeConfig } from '@/shared/utils/pdf-themes';

export interface InvoicePDFData {
  // Configuración visual del template
  themeConfig: ThemeConfig;
  headerText?: string | null;
  footerText?: string | null;
  notesDefault?: string | null;
  showIssuer?: boolean;
  showReceiver?: boolean;
  showNotes?: boolean;
  showCae?: boolean;

  // Datos de la empresa
  company: {
    name: string;
    taxId: string;
    taxCondition: string;
    address: string;
    phone?: string;
    email?: string;
    logoDataUri?: string;
  };

  // Datos de la factura
  invoice: {
    type: 'A' | 'B' | 'C';
    voucherType: string;
    fullNumber: string;
    number: number | null;
    pointOfSale: number;
    issueDate: Date;
    dueDate?: Date;
    cae?: string;
    caeExpiryDate?: Date;
    /** Data URL del QR de ARCA (RG 4892); solo si hay CAE y número, y no es de homologación */
    qrDataUrl?: string;
    /** CAE obtenido en homologación: sin QR y con la leyenda "sin validez fiscal" */
    arcaHomologation?: boolean;
  };

  // Datos del cliente
  customer: {
    name: string;
    taxId?: string;
    taxCondition: string;
    address?: string;
    phone?: string;
    email?: string;
  };

  // Líneas de productos
  lines: Array<{
    code: string;
    description: string;
    quantity: number;
    unitOfMeasure: string;
    unitPrice: number;
    vatRate: number;
    subtotal: number;
    vatAmount: number;
    total: number;
    discountPercent?: number | null;
    discountAmount?: number | null;
  }>;

  // Totales
  totals: {
    subtotal: number;
    vatAmount: number;
    otherTaxes: number;
    total: number;
    totalBeforeDiscount?: number;
    discountTotal?: number;
    /** Leyenda de moneda de referencia, ej. "Equivalente a USD 272,25 — TC $ 1.050,00" */
    foreignReference?: string;
    vatByRate?: Array<{
      rate: number;
      base: number;
      amount: number;
    }>;
  };

  // Observaciones
  notes?: string;

  // Documentos vinculados (opcional, según selección del usuario)
  linkedDocuments?: import('@/modules/commercial/shared/pdf/linked-documents-types').LinkedDocumentsData;
}
