import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { UrlTabs, UrlTabsList, UrlTabsTrigger } from '@/shared/components/ui/url-tabs';
import { getModulePermissions } from '@/shared/lib/permissions';

import { type FixedAssetStatusTab, getFixedAssetsPaginated } from './actions.server';
import { _FixedAssetsDataTable } from './components/_FixedAssetsDataTable';

interface Props {
  searchParams: DataTableSearchParams & { tab?: string };
}

export async function FixedAssetsList({ searchParams }: Props) {
  const tab: FixedAssetStatusTab = searchParams.tab === 'inactive' ? 'inactive' : 'active';
  const [{ data, total, counts }, permissions] = await Promise.all([
    getFixedAssetsPaginated(searchParams, tab),
    getModulePermissions('accounting.fixed-assets'),
  ]);

  return (
    <PermissionGuard module="accounting.fixed-assets" action="view" redirect>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight" data-testid="fixed-assets-page-title">
            Bienes de Uso
          </h1>
          <p className="text-muted-foreground">
            Registrá los bienes de la empresa, su amortización y las bajas con sus asientos
            contables
          </p>
        </div>

        <UrlTabs value={tab} paramName="tab" resetParams={['page', 'search']}>
          <UrlTabsList>
            <UrlTabsTrigger value="active">Activos ({counts.active})</UrlTabsTrigger>
            <UrlTabsTrigger value="inactive">Dados de baja ({counts.inactive})</UrlTabsTrigger>
          </UrlTabsList>
        </UrlTabs>

        <_FixedAssetsDataTable
          data={data}
          totalRows={total}
          searchParams={searchParams}
          permissions={permissions}
          tab={tab}
        />
      </div>
    </PermissionGuard>
  );
}
