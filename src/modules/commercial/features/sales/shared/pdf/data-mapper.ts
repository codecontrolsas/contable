/**
 * Mapea datos de factura del DB al formato necesario para el PDF
 */

import QRCode from 'qrcode';

import type { CustomerTaxCondition, VoucherType } from '@/generated/prisma/enums';
import { ARCA_DOC_TYPE, VOUCHER_TYPE_TO_ARCA_CODE } from '@/shared/lib/arca/constants';
import { buildArcaQrUrl } from '@/shared/lib/arca/qr';
import { resolveReceptorDoc } from '@/shared/lib/arca/voucher-mapping';
import type { ArcaQrSource } from './qr-source.server';
import type { InvoicePDFData } from './types';
import type { PdfTemplateConfig } from '@/shared/utils/pdf-themes';
import { FALLBACK_THEME_CONFIG } from '@/shared/utils/pdf-themes';
import { customerTaxConditionLabels } from '@/shared/utils/mappers';
import { VOUCHER_TYPE_LABELS } from '../../features/invoices/shared/validators';
import { foreignReferenceLegend } from '@/modules/commercial/shared/exchange-difference';

// Tipo inferido de getInvoiceById
type InvoiceData = {
  id: string;
  voucherType: string;
  number: number | null;
  fullNumber: string;
  issueDate: Date;
  dueDate: Date | null;
  subtotal: any;
  vatAmount: any;
  otherTaxes: any;
  total: any;
  notes: string | null;
  cae: string | null;
  caeExpiryDate: Date | null;
  /** Ambiente de ARCA que dio el CAE (null = CAE cargado a mano) */
  arcaEnvironment?: string | null;
  pointOfSale: {
    number: number;
    name: string;
  };
  customer: {
    name: string;
    taxId: string | null;
    taxCondition: string;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  discountTotal?: any;
  totalBeforeDiscount?: any;
  currency?: string;
  exchangeRate?: any;
  foreignTotal?: any;
  globalDiscountPercent?: any;
  globalDiscountAmount?: any;
  lines: Array<{
    quantity: any;
    unitPrice: any;
    vatRate: any;
    subtotal: any;
    vatAmount: any;
    total: any;
    description: string;
    discountPercent?: any;
    discountAmount?: any;
    product: {
      code: string;
      name: string;
      unitOfMeasure: string;
    };
  }>;
};

type CompanyData = {
  name: string;
  taxId: string | null;
  taxStatus: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};

/**
 * Mapea condición fiscal de Company a texto legible
 */
function mapCompanyTaxCondition(taxStatus: string | null): string {
  if (!taxStatus) return 'Consumidor Final';

  const mapping: Record<string, string> = {
    RESPONSABLE_INSCRIPTO: 'Responsable Inscripto',
    MONOTRIBUTO: 'Monotributista',
    EXENTO: 'Exento',
  };

  return mapping[taxStatus] || taxStatus;
}

/**
 * Extrae el tipo de factura (A, B, C) del voucherType
 */
function extractInvoiceType(voucherType: string): 'A' | 'B' | 'C' {
  if (voucherType.includes('_A')) return 'A';
  if (voucherType.includes('_B')) return 'B';
  if (voucherType.includes('_C')) return 'C';
  return 'B'; // Default
}

/**
 * Agrupa IVA por alícuota
 */
function groupVATByRate(
  lines: InvoiceData['lines']
): Array<{ rate: number; base: number; amount: number }> {
  const vatMap = new Map<number, { base: number; amount: number }>();

  for (const line of lines) {
    const rate = Number(line.vatRate);
    const subtotal = Number(line.subtotal);
    const vatAmount = Number(line.vatAmount);

    if (vatMap.has(rate)) {
      const existing = vatMap.get(rate)!;
      vatMap.set(rate, {
        base: existing.base + subtotal,
        amount: existing.amount + vatAmount,
      });
    } else {
      vatMap.set(rate, { base: subtotal, amount: vatAmount });
    }
  }

  return Array.from(vatMap.entries())
    .map(([rate, data]) => ({ rate, ...data }))
    .sort((a, b) => b.rate - a.rate);
}

const isHomologation = (invoice: InvoiceData) => Boolean(invoice.cae) && invoice.arcaEnvironment === 'HOMOLOGACION';

/** Receptor según los datos actuales del cliente; 99/0 si el documento no es válido. */
function currentReceptorDoc(invoice: InvoiceData): { docTipo: number; docNro: number } {
  try {
    return resolveReceptorDoc(invoice.customer.taxCondition as CustomerTaxCondition, invoice.customer.taxId);
  } catch {
    return { docTipo: ARCA_DOC_TYPE.SIN_IDENTIFICAR, docNro: 0 };
  }
}

/**
 * Genera el QR de ARCA (RG 4892) como data URL. Solo si hay CAE y número, y nunca para un CAE de
 * homologación (no tiene validez fiscal). CUIT y receptor salen de la autorización (`source`);
 * si no se conocen, del CUIT de la empresa (11 dígitos) y del cliente (99/0 si no es válido).
 */
async function buildQrDataUrl(
  invoice: InvoiceData,
  company: CompanyData,
  source?: ArcaQrSource,
): Promise<string | undefined> {
  if (!invoice.cae || invoice.number == null || isHomologation(invoice)) return undefined;
  const cbteTipo = VOUCHER_TYPE_TO_ARCA_CODE[invoice.voucherType as VoucherType];
  const companyCuit = (company.taxId ?? '').replace(/\D/g, '');
  const cuit = source?.cuit ?? (companyCuit.length === 11 ? companyCuit : null);
  if (!cbteTipo || !cuit) return undefined;

  const doc = source?.doc ?? currentReceptorDoc(invoice);

  const url = buildArcaQrUrl({
    issueDate: invoice.issueDate,
    cuit,
    pointOfSale: invoice.pointOfSale.number,
    cbteTipo,
    number: invoice.number,
    total: Number(invoice.total),
    docTipo: doc.docTipo,
    docNro: doc.docNro,
    cae: invoice.cae,
  });
  return QRCode.toDataURL(url, { margin: 0, width: 220 });
}

/**
 * Convierte datos de invoice + company a formato para PDF
 */
export async function mapInvoiceDataForPDF(
  invoice: InvoiceData,
  company: CompanyData,
  logoDataUri?: string,
  config?: PdfTemplateConfig,
  arcaQr?: ArcaQrSource
): Promise<InvoicePDFData> {
  const qrDataUrl = await buildQrDataUrl(invoice, company, arcaQr);
  const invoiceType = extractInvoiceType(invoice.voucherType);
  const voucherTypeLabel =
    VOUCHER_TYPE_LABELS[invoice.voucherType as keyof typeof VOUCHER_TYPE_LABELS] ||
    invoice.voucherType;

  return {
    themeConfig: config?.themeConfig ?? FALLBACK_THEME_CONFIG,
    headerText: config?.headerText,
    footerText: config?.footerText,
    notesDefault: config?.notesDefault,
    showIssuer: config?.showIssuer ?? true,
    showReceiver: config?.showReceiver ?? true,
    showNotes: config?.showNotes ?? true,
    showCae: config?.showCae ?? true,
    company: {
      name: company.name,
      taxId: company.taxId || '',
      taxCondition: mapCompanyTaxCondition(company.taxStatus),
      address: company.address || '',
      phone: company.phone || undefined,
      logoDataUri,
      email: company.email || undefined,
    },

    invoice: {
      type: invoiceType,
      voucherType: voucherTypeLabel,
      fullNumber: invoice.fullNumber,
      number: invoice.number,
      pointOfSale: invoice.pointOfSale.number,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate || undefined,
      cae: invoice.cae || undefined,
      caeExpiryDate: invoice.caeExpiryDate || undefined,
      qrDataUrl,
      arcaHomologation: isHomologation(invoice),
    },

    customer: {
      name: invoice.customer.name,
      taxId: invoice.customer.taxId || undefined,
      taxCondition:
        customerTaxConditionLabels[
          invoice.customer.taxCondition as keyof typeof customerTaxConditionLabels
        ] || invoice.customer.taxCondition,
      address: invoice.customer.address || undefined,
      phone: invoice.customer.phone || undefined,
      email: invoice.customer.email || undefined,
    },

    lines: invoice.lines.map((line) => ({
      code: line.product.code,
      description: line.description || line.product.name,
      quantity: Number(line.quantity),
      unitOfMeasure: line.product.unitOfMeasure,
      unitPrice: Number(line.unitPrice),
      vatRate: Number(line.vatRate),
      subtotal: Number(line.subtotal),
      vatAmount: Number(line.vatAmount),
      total: Number(line.total),
      discountPercent: line.discountPercent ? Number(line.discountPercent) : null,
      discountAmount: line.discountAmount ? Number(line.discountAmount) : null,
    })),

    totals: {
      subtotal: Number(invoice.subtotal),
      vatAmount: Number(invoice.vatAmount),
      otherTaxes: Number(invoice.otherTaxes),
      total: Number(invoice.total),
      vatByRate: invoiceType === 'A' ? groupVATByRate(invoice.lines) : undefined,
      totalBeforeDiscount: invoice.totalBeforeDiscount ? Number(invoice.totalBeforeDiscount) : undefined,
      discountTotal: invoice.discountTotal ? Number(invoice.discountTotal) : undefined,
      foreignReference:
        foreignReferenceLegend({
          currency: invoice.currency ?? 'ARS',
          foreignTotal: invoice.foreignTotal != null ? Number(invoice.foreignTotal) : null,
          exchangeRate: invoice.exchangeRate != null ? Number(invoice.exchangeRate) : null,
        }) ?? undefined,
    },

    notes: invoice.notes || undefined,
  };
}
