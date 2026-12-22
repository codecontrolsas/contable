import { formatFiscalDate } from '@/shared/utils/fiscal-date';

/** Datos para el QR de comprobantes electrónicos (RG 4892). */
export type ArcaQrInput = {
  issueDate: Date;
  /** CUIT del emisor (admite guiones). */
  cuit: string;
  pointOfSale: number;
  cbteTipo: number;
  number: number;
  /** Importe total en pesos. */
  total: number;
  docTipo: number;
  docNro: number;
  cae: string;
};

/**
 * Arma la URL del QR de ARCA. La fecha se formatea igual que en el PDF y en el CbteFch
 * (día argentino, formatFiscalDate) para que nunca difieran, en cualquier zona del servidor.
 */
export function buildArcaQrUrl(d: ArcaQrInput): string {
  const payload = {
    ver: 1,
    fecha: formatFiscalDate(d.issueDate, 'YYYY-MM-DD'),
    cuit: Number(d.cuit.replace(/\D/g, '')),
    ptoVta: d.pointOfSale,
    tipoCmp: d.cbteTipo,
    nroCmp: d.number,
    importe: d.total,
    moneda: 'PES',
    ctz: 1,
    tipoDocRec: d.docTipo,
    nroDocRec: d.docNro,
    tipoCodAut: 'E',
    codAut: Number(d.cae),
  };
  const base64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  return `https://www.afip.gob.ar/fe/qr/?p=${encodeURIComponent(base64)}`;
}
