import Link from 'next/link';
import { FileUp } from 'lucide-react';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { Button } from '@/shared/components/ui/button';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCompanyDocumentAiConfig } from '@/shared/lib/document-ai';
import { InvoiceForm } from './components/_InvoiceForm';
import { _SalesInvoiceFromFile } from './components/_SalesInvoiceFromFile';
import {
  getActiveCustomers,
  getActivePointsOfSale,
  getActiveProducts,
} from './helpers.server';

interface CreateInvoiceProps {
  fromQuoteId?: string;
  /** Carga desde un PDF o foto; sin lector configurado se muestra el formulario normal. */
  fromFile?: boolean;
}

export async function CreateInvoice({ fromQuoteId: quoteId, fromFile = false }: CreateInvoiceProps) {
  const [customers, pointsOfSale, products] = await Promise.all([
    getActiveCustomers(),
    getActivePointsOfSale(),
    getActiveProducts(),
  ]);
  // Al cliente va solo el nombre del proveedor, nunca la configuración ni la clave.
  const companyId = await getActiveCompanyId();
  const provider = companyId ? (await getCompanyDocumentAiConfig(companyId))?.provider : undefined;
  const providerLabel = provider && (provider === 'minimax' ? 'MiniMax' : 'Claude');
  const isFromFile = fromFile && !!providerLabel;
  // La carga desde archivo no se combina con un presupuesto.
  const fromQuoteId = isFromFile ? undefined : quoteId;

  return (
    <PermissionGuard module="commercial.invoices" action="create" redirect>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Nueva Factura de Venta</h2>
            <p className="text-muted-foreground">
              {isFromFile
                ? 'Subí la factura ya emitida y revisá los datos antes de guardarla'
                : fromQuoteId
                  ? 'Factura generada desde presupuesto. Verificá los datos y completá los campos faltantes.'
                  : 'Completa los datos para emitir una nueva factura'}
            </p>
          </div>
          {!isFromFile && !fromQuoteId && providerLabel && (
            <Button asChild variant="outline">
              <Link href="/dashboard/commercial/invoices/new?origen=archivo">
                <FileUp className="mr-2 h-4 w-4" />
                Cargar desde archivo
              </Link>
            </Button>
          )}
        </div>

        {isFromFile ? (
          <_SalesInvoiceFromFile
            customers={customers}
            pointsOfSale={pointsOfSale}
            products={products}
            providerLabel={providerLabel}
          />
        ) : (
          <InvoiceForm
            customers={customers}
            pointsOfSale={pointsOfSale}
            products={products}
            fromQuoteId={fromQuoteId}
          />
        )}
      </div>
    </PermissionGuard>
  );
}
