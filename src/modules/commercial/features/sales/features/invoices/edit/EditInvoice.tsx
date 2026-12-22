import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getInvoiceById } from '../list/actions.server';
import {
  getActiveCustomers,
  getActivePointsOfSale,
  getActiveProducts,
} from '../create/helpers.server';
import { InvoiceForm } from '../create/components/_InvoiceForm';
import { redirect } from 'next/navigation';
import { roundMoney } from '@/modules/commercial/shared/exchange-difference';

interface EditInvoiceProps {
  id: string;
}

export async function EditInvoice({ id }: EditInvoiceProps) {
  const [invoice, customers, pointsOfSale, products] = await Promise.all([
    getInvoiceById(id),
    getActiveCustomers(),
    getActivePointsOfSale(),
    getActiveProducts(),
  ]);

  // Solo se pueden editar facturas en borrador
  if (invoice.status !== 'DRAFT') {
    redirect(`/dashboard/commercial/invoices/${id}`);
  }

  // Facturas con moneda de referencia: el formulario trabaja en esa moneda (se guardó en pesos)
  const rate = invoice.currency !== 'ARS' && invoice.exchangeRate ? invoice.exchangeRate : null;
  const toFormAmount = (value: number) => (rate ? roundMoney(value / rate) : value).toString();

  // Factura ya emitida (con CAE): mientras sea borrador se corrigen número, punto de venta, tipo y CAE
  const issued = invoice.cae
    ? {
        values: {
          number: (invoice.number ?? '').toString(),
          cae: invoice.cae,
          caeExpiryDate: invoice.caeExpiryDate ?? undefined,
        },
      }
    : undefined;

  // Preparar datos iniciales para el formulario
  const initialData = {
    currency: invoice.currency === 'USD' ? ('USD' as const) : ('ARS' as const),
    exchangeRate: rate?.toString() ?? '',
    customerId: invoice.customer.id,
    pointOfSaleId: invoice.pointOfSale.id,
    voucherType: invoice.voucherType as any,
    originalInvoiceId: invoice.originalInvoice?.id ?? '',
    issueDate: new Date(invoice.issueDate),
    dueDate: invoice.dueDate ? new Date(invoice.dueDate) : undefined,
    notes: invoice.notes || '',
    internalNotes: invoice.internalNotes || '',
    lines: invoice.lines.map((line) => ({
      productId: line.product.id,
      description: line.description,
      quantity: Number(line.quantity).toString(),
      unitPrice: toFormAmount(Number(line.unitPrice)),
      vatRate: Number(line.vatRate).toString(),
      discountPercent: line.discountPercent?.toString() ?? '',
      discountAmount: line.discountAmount != null ? toFormAmount(line.discountAmount) : '',
      quoteLineId: line.quoteLineId ?? '',
    })),
    globalDiscountPercent: invoice.globalDiscountPercent?.toString() ?? '',
    globalDiscountAmount: invoice.globalDiscountAmount != null ? toFormAmount(invoice.globalDiscountAmount) : '',
  };

  return (
    <PermissionGuard module="commercial.invoices" action="update" redirect>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Editar Factura {invoice.fullNumber}
          </h2>
          <p className="text-muted-foreground">
            Modifica los datos de la factura en borrador
          </p>
        </div>

        <InvoiceForm
          customers={customers}
          pointsOfSale={pointsOfSale}
          products={products}
          mode="edit"
          invoiceId={id}
          initialData={initialData}
          issued={issued}
        />
      </div>
    </PermissionGuard>
  );
}
