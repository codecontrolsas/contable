import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getActiveCompanyId } from '@/shared/lib/company';
import { _ReportsView } from './components/_ReportsView';

/** Reportes comerciales: indicadores elegibles, período con comparación y detalle por indicador. */
export async function CrmReports() {
  const companyId = (await getActiveCompanyId()) ?? '';

  return (
    <PermissionGuard module="commercial.crm-reports" action="view" redirect>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reportes Comerciales</h1>
          <p className="text-muted-foreground">Elegí qué mirar y en qué período. Tocá un indicador para ver el detalle.</p>
        </div>
        <_ReportsView companyId={companyId} />
      </div>
    </PermissionGuard>
  );
}
