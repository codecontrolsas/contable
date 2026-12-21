import type { Metadata } from 'next';

import { FixedAssetsList } from '@/modules/accounting/features/fixed-assets';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';

export const metadata: Metadata = {
  title: 'Bienes de Uso',
};

interface Props {
  searchParams: Promise<DataTableSearchParams & { tab?: string }>;
}

export default async function FixedAssetsPage({ searchParams }: Props) {
  const params = await searchParams;
  return <FixedAssetsList searchParams={params} />;
}
