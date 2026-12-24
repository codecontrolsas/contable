import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getBoard } from '../queries.server';
import { _BoardWithPanel } from '../panel';

/** Tablero de oportunidades: columnas por etapa, "Para hoy" y "Trabadas" primero. */
export async function OpportunitiesBoard() {
  const board = await getBoard();

  return (
    <PermissionGuard module="commercial.opportunities" action="view" redirect>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Oportunidades</h1>
          <p className="text-muted-foreground">Tus negocios abiertos, por etapa. Arrastrá una tarjeta para cambiarla de etapa.</p>
        </div>
        <_BoardWithPanel initialBoard={board} />
      </div>
    </PermissionGuard>
  );
}
