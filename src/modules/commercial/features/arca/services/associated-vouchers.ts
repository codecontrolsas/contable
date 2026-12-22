import { isCreditNote, isDebitNote } from '@/modules/commercial/shared/voucher-utils';
import { VOUCHER_TYPE_MAP, formatAfipDate } from './utils';

export interface AssociatedVoucher {
  tipo: number;
  ptoVta: number;
  nro: number;
  cuit: string;
  cbteFch: string;
}

/** Comprobante asociado (CbtesAsoc) que ARCA exige para Notas de Crédito y de Débito */
export function buildAssociatedVouchers(
  invoice: {
    voucherType: string;
    originalInvoice: {
      voucherType: string;
      number: number | null;
      issueDate: Date;
      pointOfSale: { number: number };
    } | null;
  },
  cuit: string,
): AssociatedVoucher[] | undefined {
  const isNote = isCreditNote(invoice.voucherType) || isDebitNote(invoice.voucherType);
  const original = invoice.originalInvoice;
  if (!isNote || !original) return undefined;

  const tipo = VOUCHER_TYPE_MAP[original.voucherType];
  if (tipo == null) return undefined;
  // Una original sin número (borrador) no se puede referenciar
  if (original.number == null) return undefined;

  return [
    {
      tipo,
      ptoVta: original.pointOfSale.number,
      nro: original.number,
      cuit,
      cbteFch: formatAfipDate(original.issueDate),
    },
  ];
}
