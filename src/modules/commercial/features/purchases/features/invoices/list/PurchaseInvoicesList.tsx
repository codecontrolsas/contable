import { Button } from '@/shared/components/ui/button';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { getPurchaseInvoicesPaginated, getPurchaseInvoiceFacetCounts } from './actions.server';
import { _PurchaseInvoicesTable } from './components/_PurchaseInvoicesTable';
import { _ImportAFIPDialog } from './components/_ImportAFIPDialog';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCompanyDocumentAiConfig } from '@/shared/lib/document-ai';
import { DocumentFromFileButton } from '@/modules/commercial/shared/components/document-reading/DocumentFromFileButton';
import { _QuickMonthFilter } from '@/shared/components/common/_QuickMonthFilter';

interface Props {
  searchParams: DataTableSearchParams;
}

export async function PurchaseInvoicesList({ searchParams }: Props) {
  const [initialData, facetCounts, aiConfig] = await Promise.all([
    getPurchaseInvoicesPaginated(searchParams),
    getPurchaseInvoiceFacetCounts(),
    getActiveCompanyId().then((companyId) =>
      companyId ? getCompanyDocumentAiConfig(companyId) : null,
    ),
  ]);

  return (
    <PermissionGuard module="commercial.purchases" action="view" redirect>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Facturas de Compra</h1>
            <p className="text-muted-foreground">
              Registra y gestiona las facturas de tus proveedores
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PermissionGuard module="commercial.purchases" action="create">
              <_ImportAFIPDialog />
              <DocumentFromFileButton
                href="/dashboard/commercial/purchases/new?origen=archivo"
                configured={!!aiConfig}
              />
            </PermissionGuard>
            <Button asChild>
              <Link href="/dashboard/commercial/purchases/new">
                <Plus className="mr-2 h-4 w-4" />
                Nueva Factura
              </Link>
            </Button>
          </div>
        </div>

        <_QuickMonthFilter filterKey="issueDate" />

        <_PurchaseInvoicesTable data={initialData.data} totalRows={initialData.total} searchParams={searchParams} facetCounts={facetCounts} />
      </div>
    </PermissionGuard>
  );
}
