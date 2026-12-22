import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import { VOUCHER_TYPE_LABELS, type CreateIssuedInvoiceInput } from '../shared/validators';

/**
 * Controles de una factura de venta ya emitida, los mismos al cargarla y al corregirla en borrador.
 * Devuelve el número completo y el error de duplicado (para traducir también un P2002).
 * `excludeInvoiceId`: la propia factura, que no cuenta como duplicado al corregirla.
 */
export async function assertIssuedInvoiceAllowed(
  companyId: string,
  input: CreateIssuedInvoiceInput,
  excludeInvoiceId?: string
): Promise<{ fullNumber: string; duplicate: UserFacingError }> {
  if (input.voucherType === 'RECIBO') {
    throw new UserFacingError('Los recibos no se cargan como factura');
  }

  const pointOfSale = await prisma.salesPointOfSale.findFirst({
    where: { id: input.pointOfSaleId, companyId, isActive: true },
    select: { id: true, number: true, afipEnabled: true },
  });
  if (!pointOfSale) throw new UserFacingError('El punto de venta no existe o está inactivo');

  const posLabel = pointOfSale.number.toString().padStart(4, '0');
  if (pointOfSale.afipEnabled && !input.cae) {
    throw new UserFacingError(
      `El punto de venta ${posLabel} emite con AFIP: cargá el CAE y su vencimiento`
    );
  }

  const customer = await prisma.contractor.findFirst({
    where: { id: input.customerId, companyId },
    select: { id: true },
  });
  if (!customer) throw new UserFacingError('El cliente no existe');

  if (input.originalInvoiceId) {
    const original = await prisma.salesInvoice.findFirst({
      where: { id: input.originalInvoiceId, companyId, customerId: input.customerId },
      select: { id: true },
    });
    if (!original) {
      throw new UserFacingError('La factura original no existe o es de otro cliente');
    }
  }

  const fullNumber = `${posLabel}-${input.number.toString().padStart(8, '0')}`;
  const duplicate = new UserFacingError(
    `Ya existe la ${VOUCHER_TYPE_LABELS[input.voucherType]} ${fullNumber}`
  );

  const existing = await prisma.salesInvoice.findFirst({
    where: {
      pointOfSaleId: input.pointOfSaleId,
      voucherType: input.voucherType,
      number: input.number,
      ...(excludeInvoiceId && { id: { not: excludeInvoiceId } }),
    },
    select: { id: true },
  });
  if (existing) throw duplicate;

  return { fullNumber, duplicate };
}
