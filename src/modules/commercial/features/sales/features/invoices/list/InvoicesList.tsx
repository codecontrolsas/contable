import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { _QuickMonthFilter } from '@/shared/components/common/_QuickMonthFilter';
import { Button } from '@/shared/components/ui/button';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCompanyDocumentAiConfig } from '@/shared/lib/document-ai';
import { DocumentFromFileButton } from '@/modules/commercial/shared/components/document-reading/DocumentFromFileButton';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { getInvoicesPaginated, getInvoiceFacetCounts } from './actions.server';
import { _InvoicesTable } from './components/_InvoicesTable';

interface Props {
  searchParams?: DataTableSearchParams;
}

export async function InvoicesList({ searchParams = {} }: Props) {
  const [paginatedResult, facetCounts, aiConfig] = await Promise.all([
    getInvoicesPaginated(searchParams),
    getInvoiceFacetCounts(),
    getActiveCompanyId().then((companyId) =>
      companyId ? getCompanyDocumentAiConfig(companyId) : null,
    ),
  ]);

  return (
    <PermissionGuard module="commercial.invoices" action="view" redirect>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Facturas de Venta</h2>
            <p className="text-muted-foreground">
              Gestiona las facturas emitidas a tus clientes
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PermissionGuard module="commercial.invoices" action="create">
              <DocumentFromFileButton
                href="/dashboard/commercial/invoices/new?origen=archivo"
                configured={!!aiConfig}
              />
            </PermissionGuard>
            <Button asChild>
              <Link href="/dashboard/commercial/invoices/new">
                <Plus className="mr-2 h-4 w-4" />
                Nueva Factura
              </Link>
            </Button>
          </div>
        </div>

        <_QuickMonthFilter filterKey="issueDate" />

        <_InvoicesTable
          data={paginatedResult.data}
          totalRows={paginatedResult.total}
          searchParams={searchParams}
          facetCounts={facetCounts}
        />
      </div>
    </PermissionGuard>
  );
}
