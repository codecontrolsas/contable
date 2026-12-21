import type { Metadata } from 'next';

import { CompanyDocumentsList } from '@/modules/documents';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';

export const metadata: Metadata = {
  title: 'Documentos de Empresa',
};

export default async function CompanyDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<DataTableSearchParams>;
}) {
  const params = await searchParams;
  return <CompanyDocumentsList searchParams={params} />;
}
