import 'server-only';

import type { Prisma, PrismaClient } from '@/generated/prisma/client';

/** CUIT emisor y documento del receptor tal como se autorizaron en ARCA (para el QR del PDF). */
export type ArcaQrSource = {
  cuit: string | null;
  doc: { docTipo: number; docNro: number } | null;
};

type Client = {
  arcaRequest: Pick<PrismaClient['arcaRequest'], 'findFirst'>;
  arcaCredential: Pick<PrismaClient['arcaCredential'], 'findUnique'>;
};

const cuitDigits = (value: unknown): string | null => {
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : '';
  return digits.length === 11 ? digits : null;
};

/**
 * Datos del QR que no deben cambiar si después se edita la empresa o el cliente:
 * - CUIT: el de la credencial del ambiente que dio el CAE (`arcaEnvironment`); si no hay, el
 *   `_emisor` del FECAESolicitar aprobado.
 * - Documento del receptor: DocTipo/DocNro del FECAESolicitar aprobado.
 * El pedido se busca por CAE, así también aparecen las ND/NC por diferencia de cambio (su log no
 * está vinculado a la factura). Lo que no se encuentra queda null y el PDF usa el CUIT de la
 * empresa (validado a 11 dígitos) y el documento del cliente (99/0 si no es válido).
 */
export async function resolveArcaQrSource(
  client: Client,
  invoice: { companyId: string; cae: string | null; arcaEnvironment: string | null },
): Promise<ArcaQrSource> {
  if (!invoice.cae) return { cuit: null, doc: null };

  const [log, credential] = await Promise.all([
    client.arcaRequest.findFirst({
      where: { companyId: invoice.companyId, cae: invoice.cae, result: 'A', method: 'FECAESolicitar' },
      orderBy: { createdAt: 'desc' },
      select: { request: true },
    }),
    invoice.arcaEnvironment
      ? client.arcaCredential.findUnique({
          where: { companyId_environment: { companyId: invoice.companyId, environment: invoice.arcaEnvironment } },
          select: { cuit: true },
        })
      : null,
  ]);

  const sent = log?.request && typeof log.request === 'object' ? (log.request as Prisma.JsonObject) : null;
  const emisor = sent?._emisor && typeof sent._emisor === 'object' ? (sent._emisor as Prisma.JsonObject) : null;
  const docTipo = Number(sent?.DocTipo);
  const docNro = Number(sent?.DocNro);

  return {
    cuit: cuitDigits(credential?.cuit) ?? cuitDigits(emisor?.cuit),
    doc: sent && Number.isInteger(docTipo) && Number.isInteger(docNro) && sent.DocTipo != null ? { docTipo, docNro } : null,
  };
}
