import Link from 'next/link';
import { FileUp } from 'lucide-react';
import { getSuppliersForSelect, getProductsForSelect } from '../list/actions.server';
import { _PurchaseInvoiceForm } from './components/_PurchaseInvoiceForm';
import { _PurchaseInvoiceFromFile } from './components/_PurchaseInvoiceFromFile';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { Button } from '@/shared/components/ui/button';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCompanyDocumentAiConfig } from '@/shared/lib/document-ai';

interface CreatePurchaseInvoiceProps {
  /** Carga desde un PDF o foto; sin lector configurado se muestra el formulario normal. */
  fromFile?: boolean;
}

export async function CreatePurchaseInvoice({ fromFile = false }: CreatePurchaseInvoiceProps) {
  const [suppliers, products] = await Promise.all([
    getSuppliersForSelect(),
    getProductsForSelect(),
  ]);
  // Al cliente va solo el nombre del proveedor, nunca la configuración ni la clave.
  const companyId = await getActiveCompanyId();
  const provider = companyId ? (await getCompanyDocumentAiConfig(companyId))?.provider : undefined;
  const providerLabel = provider && (provider === 'minimax' ? 'MiniMax' : 'Claude');

  return (
    <PermissionGuard module="commercial.purchases" action="create" redirect>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Nueva Factura de Compra</h1>
            <p className="text-muted-foreground">
              {fromFile && providerLabel
                ? 'Subí la factura y revisá los datos antes de guardarla'
                : 'Registra una nueva factura de compra de un proveedor'}
            </p>
          </div>
          {!fromFile && providerLabel && (
            <Button asChild variant="outline">
              <Link href="/dashboard/commercial/purchases/new?origen=archivo">
                <FileUp className="mr-2 h-4 w-4" />
                Cargar desde archivo
              </Link>
            </Button>
          )}
        </div>

        {fromFile && providerLabel ? (
          <_PurchaseInvoiceFromFile
            suppliers={suppliers}
            products={products}
            providerLabel={providerLabel}
          />
        ) : (
          <_PurchaseInvoiceForm suppliers={suppliers} products={products} />
        )}
      </div>
    </PermissionGuard>
  );
}
