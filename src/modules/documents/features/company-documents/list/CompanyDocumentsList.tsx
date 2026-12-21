import { FileText, FileType } from 'lucide-react';
import { Suspense } from 'react';

import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import {
  UrlTabs,
  UrlTabsContent,
  UrlTabsList,
  UrlTabsTrigger,
} from '@/shared/components/ui/url-tabs';
import { getActiveCompanyId } from '@/shared/lib/company';

import { getDocumentTypesPaginated } from '../../document-types/list/actions.server';
import { CompanyTabContent } from '../../overview/components/CompanyTabContent';
import { _DocumentTypesTab } from '../../overview/components/_DocumentTypesTab';
import { _SubTabSkeleton } from '../../overview/components/_TabSkeleton';
import { _UniversalUploadModal } from '../../overview/components/_UniversalUploadModal';

// ============================================
// TYPES
// ============================================

type CompanyDocumentsTab = 'documents' | 'types';

interface Props {
  searchParams: DataTableSearchParams;
}

// ============================================
// SUB-COMPONENTS
// ============================================

async function CompanyDocumentTypesContent({ searchParams }: Props) {
  const result = await getDocumentTypesPaginated(searchParams, 'COMPANY');

  return (
    <_DocumentTypesTab
      data={result.data}
      totalRows={result.total}
      searchParams={searchParams}
      currentTab="COMPANY"
      lockedAppliesTo="COMPANY"
    />
  );
}

// ============================================
// COMPONENT
// ============================================

/**
 * Documentos de Empresa: documentos corporativos (con carga) y sus tipos de documento.
 * Funciona aunque el módulo Documentos (empleados/equipos) esté apagado: usa el
 * permiso company.documents.
 */
export async function CompanyDocumentsList({ searchParams }: Props) {
  const companyId = await getActiveCompanyId();
  if (!companyId) {
    throw new Error('No hay empresa activa');
  }

  const currentTab: CompanyDocumentsTab = searchParams.tab === 'types' ? 'types' : 'documents';

  return (
    <PermissionGuard module="company.documents" action="view" redirect>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Documentos de Empresa</h1>
            <p className="text-muted-foreground">
              Gestiona los documentos corporativos de tu empresa
            </p>
          </div>

          {currentTab === 'documents' && (
            <PermissionGuard module="company.documents" action="create">
              <_UniversalUploadModal currentTab="company" companyId={companyId} lockEntityType />
            </PermissionGuard>
          )}
        </div>

        <UrlTabs
          value={currentTab}
          paramName="tab"
          resetParams={['page', 'docTypeTab']}
          className="space-y-6"
        >
          <UrlTabsList className="grid w-full max-w-sm grid-cols-2">
            <UrlTabsTrigger value="documents" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Documentos
            </UrlTabsTrigger>
            <UrlTabsTrigger value="types" className="flex items-center gap-2">
              <FileType className="h-4 w-4" />
              Tipos de documento
            </UrlTabsTrigger>
          </UrlTabsList>

          <UrlTabsContent value="documents">
            <Suspense fallback={<_SubTabSkeleton />}>
              <CompanyTabContent searchParams={searchParams} />
            </Suspense>
          </UrlTabsContent>

          <UrlTabsContent value="types">
            <Suspense fallback={<_SubTabSkeleton />}>
              <CompanyDocumentTypesContent searchParams={searchParams} />
            </Suspense>
          </UrlTabsContent>
        </UrlTabs>
      </div>
    </PermissionGuard>
  );
}
