import { PermissionGuard } from '@/shared/components/common/PermissionGuard';

import { getDocumentAiSettings } from './actions.server';
import { _DocumentAiSettingsForm } from './components/_DocumentAiSettingsForm';

/** Configuración de la lectura de facturas con IA (proveedor, modelo y claves) de la empresa. */
export async function DocumentAiSettings() {
  return (
    <PermissionGuard module="company.general.users" action="view" redirect>
      <DocumentAiSettingsContent />
    </PermissionGuard>
  );
}

async function DocumentAiSettingsContent() {
  const settings = await getDocumentAiSettings();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Lectura con IA</h1>
        <p className="text-muted-foreground">
          Elegí el proveedor, el modelo y las claves que se usan para leer facturas desde un archivo.
        </p>
      </div>
      <_DocumentAiSettingsForm initial={settings} />
    </div>
  );
}
