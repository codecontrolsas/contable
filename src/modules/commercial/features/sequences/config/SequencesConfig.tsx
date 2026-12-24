import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getSequences } from '../queries.server';
import { _SequencesTable } from './components/_SequencesTable';

/** Configuración → Comercial → Secuencias de seguimiento. */
export async function SequencesConfig() {
  const sequences = await getSequences();
  return (
    <PermissionGuard module="commercial.followup" action="update" redirect>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Secuencias de seguimiento</h1>
          <p className="text-muted-foreground">
            Plantillas de pasos que crean los compromisos de a uno: al cumplir un paso se crea el siguiente.
          </p>
        </div>
        <_SequencesTable sequences={sequences} />
      </div>
    </PermissionGuard>
  );
}
