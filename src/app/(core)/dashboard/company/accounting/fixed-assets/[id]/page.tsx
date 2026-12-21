import type { Metadata } from 'next';

import { FixedAssetDetail } from '@/modules/accounting/features/fixed-assets';

export const metadata: Metadata = {
  title: 'Bien de Uso',
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function FixedAssetDetailPage({ params }: Props) {
  const { id } = await params;
  return <FixedAssetDetail id={id} />;
}
