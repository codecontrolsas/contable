import { getSuppliersForSelect, getProductsForSelect } from '../list/actions.server';
import { _PurchaseInvoiceForm } from './components/_PurchaseInvoiceForm';
import { _PurchaseInvoiceFromFile } from './components/_PurchaseInvoiceFromFile';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCompanyDocumentAiConfig } from '@/shared/lib/document-ai';
import { DOCUMENT_AI_PROVIDER_LABELS } from '@/shared/lib/document-ai/models';
import { DocumentFromFileButton } from '@/modules/commercial/shared/components/document-reading/DocumentFromFileButton';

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
  const providerLabel = provider && DOCUMENT_AI_PROVIDER_LABELS[provider];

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
          {!fromFile && (
            <DocumentFromFileButton
              href="/dashboard/commercial/purchases/new?origen=archivo"
              configured={!!providerLabel}
            />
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
