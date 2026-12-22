import type {
  CustomerTaxCondition,
  PerceptionType,
  VoucherType,
} from '@/generated/prisma/enums';

/**
 * Mapeo de VoucherType (interno) → código de comprobante ARCA (CbteTipo).
 * Referencia: FEParamGetTiposCbte. El recibo no es un comprobante WSFE.
 */
export const VOUCHER_TYPE_TO_ARCA_CODE: Record<VoucherType, number | null> = {
  FACTURA_A: 1,
  NOTA_DEBITO_A: 2,
  NOTA_CREDITO_A: 3,
  FACTURA_B: 6,
  NOTA_DEBITO_B: 7,
  NOTA_CREDITO_B: 8,
  FACTURA_C: 11,
  NOTA_DEBITO_C: 12,
  NOTA_CREDITO_C: 13,
  RECIBO: null,
};

/** Alícuota de IVA (como string del porcentaje) → Id ARCA (FEParamGetTiposIva). */
export const VAT_RATE_TO_ARCA_ID: Record<string, number> = {
  '0': 3,
  '2.5': 9,
  '5': 8,
  '10.5': 4,
  '21': 5,
  '27': 6,
};

/** Tipos de documento del receptor (DocTipo). */
export const ARCA_DOC_TYPE = {
  CUIT: 80,
  CUIL: 86,
  DNI: 96,
  SIN_IDENTIFICAR: 99,
} as const;

/** Condición frente al IVA del receptor (CondicionIVAReceptorId, RG 5616). */
export const ARCA_RECEPTOR_IVA_CONDITION: Record<CustomerTaxCondition, number> = {
  RESPONSABLE_INSCRIPTO: 1,
  EXENTO: 4,
  CONSUMIDOR_FINAL: 5,
  MONOTRIBUTISTA: 6,
};

/** Percepción → Id de tributo ARCA. Confirmar con FEParamGetTiposTributos en homologación. */
export const PERCEPTION_TO_ARCA_TRIBUTO: Record<PerceptionType, number> = {
  IVA: 6,
  IIBB: 7,
  MUNICIPAL: 8,
};

/** Desde este total ARCA exige identificar al consumidor final (RG 5700: verificar el valor vigente). */
export const ARCA_CF_IDENTIFICATION_THRESHOLD = 10_000_000;

/** Días de diferencia admitidos entre CbteFch y hoy según Concepto (1 productos, 2 servicios, 3 ambos). */
export const ARCA_DATE_WINDOW_DAYS: Record<1 | 2 | 3, number> = { 1: 5, 2: 10, 3: 10 };
