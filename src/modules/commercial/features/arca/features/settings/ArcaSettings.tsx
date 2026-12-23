import { PermissionGuard } from '@/shared/components/common/PermissionGuard';

import { getArcaSettings } from './actions.server';
import { ArcaConnectionTest } from './components/_ArcaConnectionTest';
import { ArcaCredentialCard } from './components/_ArcaCredentialCard';
import { ArcaCsrWizard } from './components/_ArcaCsrWizard';
import { ArcaRequestsTable } from './components/_ArcaRequestsTable';

const ENVIRONMENTS = ['HOMOLOGACION', 'PRODUCCION'] as const;

export async function ArcaSettings() {
  const { credentials, recentRequests, companyId, companyCuit, companyCuitValid } = await getArcaSettings();

  return (
    <PermissionGuard module="commercial.arca" action="view" redirect>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">ARCA - Factura electrónica</h2>
          <p className="text-muted-foreground">
            Certificados y credenciales para emitir comprobantes con CAE (ex AFIP).
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {ENVIRONMENTS.map((environment) => (
            <ArcaCredentialCard
              key={environment}
              environment={environment}
              credential={credentials.find((c) => c.environment === environment) ?? null}
            />
          ))}
        </div>

        <ArcaConnectionTest hasActive={credentials.some((c) => c.isActive)} />

        <ArcaCsrWizard
          credentials={credentials}
          companyId={companyId}
          companyCuit={companyCuit}
          companyCuitValid={companyCuitValid}
        />

        <section className="space-y-2">
          <h3 className="text-lg font-semibold">Últimos pedidos a ARCA</h3>
          <ArcaRequestsTable data={recentRequests} />
        </section>
      </div>
    </PermissionGuard>
  );
}
